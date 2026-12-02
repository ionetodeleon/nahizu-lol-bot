// Genera el par de claves del updater (una sola vez) y deja la PÚBLICA en `tauri.updater.conf.json`.
// La PRIVADA queda en el archivo indicado (por defecto ~/.tauri/nahizu-sensei.key) y se carga como secret `TAURI_SIGNING_PRIVATE_KEY`
// (+ `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` si le pusiste contraseña) en el repo privado. Nunca se commitea.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, URL } from 'node:url';
import process from 'node:process';

const keyFile = process.argv[2] ?? join(homedir(), '.tauri', 'nahizu-sensei.key');
if (existsSync(keyFile)) {
  process.stderr.write(
    `Ya existe ${keyFile}: no lo piso. Borralo a mano si de verdad querés una clave nueva (los usuarios con la versión anterior dejarían de actualizarse).\n`,
  );
  process.exit(1);
}
execFileSync('pnpm', ['exec', 'tauri', 'signer', 'generate', '-w', keyFile], {
  stdio: 'inherit',
  shell: true,
});
const pub = readFileSync(`${keyFile}.pub`, 'utf8').trim();
const confPath = fileURLToPath(new URL('../src-tauri/tauri.updater.conf.json', import.meta.url));
const conf = JSON.parse(readFileSync(confPath, 'utf8'));
conf.plugins.updater.pubkey = pub;
writeFileSync(confPath, `${JSON.stringify(conf, null, 2)}\n`);
process.stdout.write(
  `\nListo.\n- Clave pública guardada en tauri.updater.conf.json (commiteala).\n- Clave privada: ${keyFile}\n  Copiá TODO su contenido al secret TAURI_SIGNING_PRIVATE_KEY del repo privado (Settings → Secrets and variables → Actions).\n`,
);
