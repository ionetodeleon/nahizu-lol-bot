/**
 * `pnpm meta:publish [--patch 16.23] [--dry-run] [--force]` — exporta los agregados del parche (JSON comprimido, sin datos personales) y los sube como asset
 * al release `meta` del repo público de releases. Las demás instalaciones lo descargan al iniciar: no necesitan key de Riot para la meta.
 * Se corre en la PC del autor (la que recolecta). Token: `RELEASES_TOKEN` (fine-grained, escritura de contenido SOLO sobre ese repo).
 */
import fs from 'node:fs';
import path from 'node:path';
import { loadConfig } from '../config';
import { publishAssets } from './github-release';
import { META_PROFILES, PROFILE_NAME, profileLabel } from '@lolcoach/shared';
import {
  MetaManifest,
  buildMetaFile,
  canReplacePublished,
  mergeManifest,
  packMetaFile,
  type Publication,
} from './share';
import { openMetaRuntime } from './runtime';
import { formatProfileReport, profileReport } from './profile-report';
import { profileTable, writeStepSummary } from './step-summary';

const out = (s = '') => process.stdout.write(`${s}\n`);
const args = process.argv.slice(2);
const flag = (name: string) => args.includes(name);
/** `--force` (o PUBLISH_FORCE=1): publica aunque haya una meta con más partidas ya publicada. */
const force = flag('--force') || process.env.PUBLISH_FORCE === '1';
const opt = (name: string) => args[args.indexOf(name) + 1];
const config = loadConfig();
const rt = await openMetaRuntime(config);
const patch = flag('--patch') ? (opt('--patch') ?? rt.patch) : rt.patch;
const owner = process.env.RELEASES_OWNER ?? 'ionetodeleon';
const repo = process.env.RELEASES_REPO ?? 'nahizu-lol-bot-releases';
const baseUrl = config.metaSync.baseUrl;

let manifest: MetaManifest | null = null;
// Manifiesto: se parte del que ya está publicado (público, sin token) para conservar los otros parches.
// Un 404 es la primera publicación; cualquier otro fallo (sin red, 5xx, manifiesto roto) NO permite publicar a ciegas: se podría pisar una meta mejor.
try {
  const res = await fetch(`${baseUrl}/meta-manifest.json`, { signal: AbortSignal.timeout(15_000) });
  if (res.ok) manifest = MetaManifest.parse(await res.json());
  else if (res.status !== 404) throw new Error(`HTTP ${res.status}`);
} catch (err) {
  if (!force) {
    out(
      `No pude leer lo ya publicado (${err instanceof Error ? err.message : String(err)}), así que no publico para no pisar una meta con más partidas. Reintentá o usá --force.`,
    );
    rt.db.close();
    process.exit(1);
  }
}
const report = profileReport(rt.store, patch, config.meta.minSample);
out(`Muestra por perfil (parche ${patch}):`);
for (const l of formatProfileReport(report, (p) => PROFILE_NAME[p])) out(l);
const pubs: Publication[] = [];
const outcome: Record<string, string> = {};
for (const profile of META_PROFILES) {
  const file = buildMetaFile(rt.store, patch, profile, {
    minSample: config.meta.minSample,
    label: profileLabel(
      profile,
      profile === 'standard' ? config.meta.standardMinTier : 'MASTER',
      profile === 'high_elo' ? config.meta.highEloPlatforms : undefined,
    ),
  });
  if (file.groups.length === 0) {
    out(
      `${PROFILE_NAME[profile]}: sin agregados del parche ${patch} con ${config.meta.minSample}+ partidas por campeón/rol; no se publica.`,
    );
    outcome[profile] = 'sin muestra suficiente';
    continue;
  }
  const pub = packMetaFile(file);
  out(
    `${PROFILE_NAME[profile]} · parche ${patch}: ${file.groups.length} combinaciones · ${pub.entry.games} partidas · ${(pub.gz.length / 1024).toFixed(0)} KB · sha256 ${pub.entry.sha256.slice(0, 12)}…`,
  );
  // Una base nueva (cache vacío, otra máquina) tiene menos partidas que la ya publicada: no se pisa una meta mejor con una peor.
  const published = manifest?.patches.find((e) => e.patch === patch && e.profile === profile);
  if (!canReplacePublished(published, pub.entry, force)) {
    out(
      `${PROFILE_NAME[profile]}: ya hay una publicada con más partidas (${published?.games ?? 0} > ${pub.entry.games}); no se reemplaza (--force para forzar).`,
    );
    outcome[profile] = 'ya había una con más partidas';
    continue;
  }
  outcome[profile] = 'publicado';
  pubs.push(pub);
  manifest = mergeManifest(manifest, pub.entry);
}
if (pubs.length === 0 || !manifest) {
  out('Nada que publicar (corré pnpm meta:collect).');
  rt.db.close();
  process.exit(1);
}
out('\nResumen de la publicación:');
for (const profile of META_PROFILES)
  out(`  ${PROFILE_NAME[profile].padEnd(14)} ${outcome[profile] ?? '—'}`);
writeStepSummary(profileTable(patch, report, outcome));
const statusBytes = Buffer.from(
  `${JSON.stringify({ patch, at: new Date().toISOString(), minSample: config.meta.minSample, lastRun: JSON.parse(rt.store.kvGet('run_modes') ?? 'null'), profiles: report.map((r) => ({ ...r, publish: outcome[r.profile] ?? 'no' })) }, null, 2)}\n`,
);
const manifestBytes = Buffer.from(`${JSON.stringify(manifest, null, 2)}\n`);

if (flag('--dry-run')) {
  const dir = path.join(config.dataDir, 'meta-publish');
  fs.mkdirSync(dir, { recursive: true });
  for (const pub of pubs) fs.writeFileSync(path.join(dir, pub.entry.file), pub.gz);
  fs.writeFileSync(path.join(dir, 'meta-manifest.json'), manifestBytes);
  out(`--dry-run: escribí los archivos en ${dir} (no se subió nada).`);
  rt.db.close();
  process.exit(0);
}

const token = process.env.RELEASES_TOKEN ?? process.env.GITHUB_TOKEN;
if (!token) {
  out(
    'Falta el token: definí RELEASES_TOKEN (fine-grained, escritura de contenido sobre el repo de releases) o corré con --dry-run.',
  );
  rt.db.close();
  process.exit(1);
}
try {
  await publishAssets({ owner, repo, tag: 'meta', token, log: out }, [
    ...pubs.map((pub) => ({
      name: pub.entry.file,
      data: pub.gz,
      contentType: 'application/gzip',
    })),
    { name: 'meta-manifest.json', data: manifestBytes, contentType: 'application/json' },
    { name: 'meta-status.json', data: statusBytes, contentType: 'application/json' },
  ]);
  out(`Publicado en https://github.com/${owner}/${repo}/releases/tag/meta`);
} catch (err) {
  out(`No se pudo publicar: ${err instanceof Error ? err.message : String(err)}`);
  process.exitCode = 1;
}
rt.db.close();
