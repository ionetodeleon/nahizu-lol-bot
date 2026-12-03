// Cambia la versión de la app en todos los lugares a la vez. Uso: pnpm release:version 0.2.0
import { readFileSync, writeFileSync } from 'node:fs';
import process from 'node:process';
import { URL } from 'node:url';

const v = process.argv[2];
if (!v || !/^\d+\.\d+\.\d+(-[\w.]+)?$/.test(v)) {
  process.stderr.write('Uso: pnpm release:version X.Y.Z\n');
  process.exit(1);
}
const path = (p) => new URL(`../${p}`, import.meta.url);
const json = (p) => {
  const o = JSON.parse(readFileSync(path(p), 'utf8'));
  o.version = v;
  writeFileSync(path(p), `${JSON.stringify(o, null, 2)}\n`);
};
json('apps/desktop/src-tauri/tauri.conf.json');
json('apps/desktop/package.json');
const cargo = readFileSync(path('apps/desktop/src-tauri/Cargo.toml'), 'utf8').replace(
  /^version\s*=\s*"[^"]+"/m,
  `version = "${v}"`,
);
writeFileSync(path('apps/desktop/src-tauri/Cargo.toml'), cargo);
// Cargo.lock también lleva la versión del paquete: si queda vieja, `cargo build --locked` y el release fallan.
const lockPath = path('apps/desktop/src-tauri/Cargo.lock');
const lock = readFileSync(lockPath, 'utf8');
const pkg = /(\[\[package\]\]\r?\nname = "nahizu-sensei"\r?\nversion = ")[^"]+(")/;
if (!pkg.test(lock)) {
  process.stderr.write('No encontré el paquete nahizu-sensei en Cargo.lock.\n');
  process.exit(1);
}
writeFileSync(lockPath, lock.replace(pkg, `$1${v}$2`));
process.stdout.write(
  `Versión ${v} aplicada. Commiteá y creá el tag: git tag v${v} && git push origin v${v}\n`,
);
