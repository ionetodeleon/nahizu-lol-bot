/** `pnpm meta:status` — qué hay en la base de la meta y qué tan confiable es. */
import fs from 'node:fs';
import path from 'node:path';
import { loadConfig } from '../config';
import { resolveChampions } from './champions';
import { coverage, formatChampion, formatCoverage } from './coverage';
import { openMetaRuntime } from './runtime';
import { PROFILE_NAME } from '@lolcoach/shared';
import { formatProfileReport, profileReport } from './profile-report';
import { profileTable, writeStepSummary } from './step-summary';

const out = (s = '') => process.stdout.write(`${s}\n`);
const argv = process.argv.slice(2);
const all = argv.includes('--all');
const champIdx = argv.indexOf('--champ');
const champArg = champIdx >= 0 ? argv[champIdx + 1] : undefined;
const config = loadConfig();
const rt = await openMetaRuntime(config);
const sum = rt.store.summary();
const name = (id: number) => rt.championsMap.get(id)?.name ?? `#${id}`;

out(`Meta — parche vigente ${rt.patch} · muestra mínima ${config.meta.minSample}`);
out(
  `Partidas: ${sum.used} usadas · ${sum.skipped} descartadas · ${sum.participants} participantes · ${sum.players} jugadores de la escalera`,
);
{
  const size = rt.store.size();
  const mb = (n: number) => `${(n / 1_048_576).toFixed(1)} MB`;
  const onDisk = ['', '-wal', '-shm'].reduce((a, ext) => {
    try {
      return a + fs.statSync(path.join(config.dataDir, `nahizu-sensei.sqlite${ext}`)).size;
    } catch {
      return a;
    }
  }, 0);
  out(
    `\nBase de datos: ${mb(onDisk)} en disco (${mb(size.bytes)} de datos, ${mb(size.freeBytes)} libres tras podar)`,
  );
  for (const t of size.tables)
    out(
      `  ${t.name.padEnd(18)} ${String(t.rows).padStart(9)} filas${t.bytes !== null ? ` · ${mb(t.bytes)}` : ''}`,
    );
  out(
    '  Retención: filas por participante solo del parche vigente y el anterior; los agregados de parches viejos se mantienen. Nunca se guarda el JSON de partidas ni timelines.',
  );
}
writeStepSummary(profileTable(rt.patch, profileReport(rt.store, rt.patch, config.meta.minSample)));
out(`\nPor perfil (parche ${rt.patch}, muestra mínima ${config.meta.minSample}):`);
for (const l of formatProfileReport(
  profileReport(rt.store, rt.patch, config.meta.minSample),
  (p) => PROFILE_NAME[p],
))
  out(l);
out('\nPor parche:');
for (const p of sum.byPatch) out(`  ${p.patch.padEnd(8)} ${p.matches} partidas`);
if (sum.byPatch.length === 0) out('  (todavía no hay datos: corré pnpm meta:collect)');

out('\nCampeón + rol con más partidas:');
for (const c of sum.topChampions)
  out(
    `  ${c.patch.padEnd(8)} ${name(c.championId).padEnd(14)} ${c.role.padEnd(8)} ${String(c.games).padStart(5)} ${c.games >= config.meta.minSample ? '✓' : '· (muestra insuficiente)'}`,
  );

if (config.meta.champions.length > 0) {
  const { keys, unknown } = resolveChampions(config.meta.champions, rt.champions);
  out('\nCobertura de META_CHAMPIONS:');
  for (const u of unknown) out(`  ⚠ ${u}: nombre no reconocido`);
  for (const k of keys) {
    const rows = ['TOP', 'JUNGLE', 'MIDDLE', 'BOTTOM', 'UTILITY'].flatMap((role) => {
      const r = rt.store.resolvePatch(k, role, rt.patch);
      const games = rt.store.total({ patch: rt.patch, championId: k, role }).games;
      return games > 0 || r ? [{ role, games, r }] : [];
    });
    if (rows.length === 0) out(`  ${name(k)}: sin datos`);
    for (const { role, games, r } of rows)
      out(
        `  ${name(k)} ${role}: ${games} en ${rt.patch}${r ? (r.fallback ? ` → se usaría ${r.patch} (${r.games})` : ' ✓') : ' · insuficiente'}`,
      );
  }
}

// Cobertura por perfil (estándar / alto elo): cuántos campeón+rol alcanzan la muestra mínima y cuáles no.
{
  const cov = coverage(
    rt.store,
    rt.patch,
    config.meta.minSample,
    rt.champions.map((c) => c.key),
    name,
  );
  if (champArg) {
    const { keys, unknown } = resolveChampions([champArg], rt.champions);
    if (unknown.length > 0 || keys.size === 0) out(`\n⚠ No reconozco el campeón "${champArg}".`);
    for (const k of keys) out(formatChampion(cov, k, { nameOf: name }));
  } else out(formatCoverage(cov, { all, nameOf: name }));
}
rt.db.close();
