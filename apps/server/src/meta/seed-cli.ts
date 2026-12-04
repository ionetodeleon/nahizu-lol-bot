/**
 * `pnpm meta:seed-ci [--dry-run]` — sube tu base local (SOLO lo agregable de la meta, comprimida) como asset `meta-seed.sqlite.gz` del release `meta-seed`
 * del repo de releases. El workflow del cron la baja y la usa como punto de partida cuando su caché está vacía (no arranca de cero).
 * Hay que correrlo una sola vez (o cuando quieras reiniciar la base del cron con la tuya). Token: `RELEASES_TOKEN`, el mismo de `meta:publish`.
 * Nada personal viaja: se descartan tu perfil, tus partidas, objetivos, caché de Riot y los jugadores muestreados (ver `seed.ts`).
 */
import fs from 'node:fs';
import path from 'node:path';
import { loadConfig } from '../config';
import { publishAssets } from './github-release';
import { SEED_NAME, SEED_TAG, buildSeed } from './seed';

const out = (s = '') => process.stdout.write(`${s}\n`);
const config = loadConfig();
const dbFile = path.join(config.dataDir, 'nahizu-sensei.sqlite');
const gz = path.join(config.dataDir, SEED_NAME);
const owner = process.env.RELEASES_OWNER ?? 'ionetodeleon';
const repo = process.env.RELEASES_REPO ?? 'nahizu-lol-bot-releases';

out(`Armo la semilla desde ${dbFile} …`);
const s = await buildSeed(dbFile, gz);
out(
  `${s.matches.toLocaleString('es-AR')} partidas · ${s.participants.toLocaleString('es-AR')} participantes · ${(s.rawBytes / 1048576).toFixed(0)} MB → ${(s.gzBytes / 1048576).toFixed(0)} MB comprimida (${gz})`,
);
if (process.argv.includes('--dry-run')) {
  out('--dry-run: no se subió nada.');
  process.exit(0);
}
const token = process.env.RELEASES_TOKEN ?? process.env.GITHUB_TOKEN;
if (!token) {
  out('Falta RELEASES_TOKEN (el mismo de meta:publish) o corré con --dry-run.');
  process.exit(1);
}
try {
  const { urls } = await publishAssets(
    {
      owner,
      repo,
      tag: SEED_TAG,
      token,
      log: out,
      title: 'Semilla de la base del cron',
      body: 'Base agregable (sin datos personales) para que el cron de la meta no arranque de cero. No es una versión de la app. Se puede borrar.',
    },
    [{ name: SEED_NAME, data: fs.readFileSync(gz), contentType: 'application/gzip' }],
  );
  out(`Listo: ${urls[0]}\nEl cron la usa solo cuando su caché está vacía.`);
} catch (err) {
  out(`No se pudo subir: ${err instanceof Error ? err.message : String(err)}`);
  process.exitCode = 1;
}
