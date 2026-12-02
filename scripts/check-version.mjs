// Verifica que la versión del tag (vX.Y.Z) coincida con la de la app en todos los lugares donde vive.
// Uso: node scripts/check-version.mjs v0.1.0
import { readFileSync } from 'node:fs';
import process from 'node:process';
import { URL } from 'node:url';

const tag = (process.argv[2] ?? '').replace(/^v/, '');
const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const versions = {
  'apps/desktop/src-tauri/tauri.conf.json': JSON.parse(
    read('apps/desktop/src-tauri/tauri.conf.json'),
  ).version,
  'apps/desktop/package.json': JSON.parse(read('apps/desktop/package.json')).version,
  'apps/desktop/src-tauri/Cargo.toml': /^version\s*=\s*"([^"]+)"/m.exec(
    read('apps/desktop/src-tauri/Cargo.toml'),
  )?.[1],
};
let bad = false;
for (const [file, v] of Object.entries(versions)) {
  const ok = v === tag;
  process.stdout.write(`${ok ? 'OK ' : 'MAL'} ${file}: ${v}\n`);
  if (!ok) bad = true;
}
if (!/^\d+\.\d+\.\d+(-[\w.]+)?$/.test(tag)) {
  process.stderr.write(`El tag "${process.argv[2]}" no es vX.Y.Z.\n`);
  bad = true;
}
if (bad) {
  process.stderr.write(
    `\nLas versiones no coinciden con el tag. Corré: pnpm release:version ${tag || 'X.Y.Z'}  y commiteá.\n`,
  );
  process.exit(1);
}
