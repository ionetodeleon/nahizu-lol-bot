// Prepara lo que el instalador lleva como "sidecar": el server empaquetado (`resources/server.mjs`) y el Node que lo ejecuta
// (`binaries/node-<triple>[.exe]`, el nombre que exige Tauri para los binarios externos). Se corre antes de `tauri build`/`tauri dev`.
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, existsSync, chmodSync, writeFileSync } from 'node:fs';
import { fileURLToPath, URL } from 'node:url';
import process from 'node:process';

const root = fileURLToPath(new URL('../../..', import.meta.url));
const tauriDir = fileURLToPath(new URL('../src-tauri/', import.meta.url));

// 1) Node >= 22.13 (trae `node:sqlite` sin compilar nada).
const [major, minor] = process.versions.node.split('.').map(Number);
if (major < 22 || (major === 22 && minor < 13)) {
  process.stderr.write(
    `Hace falta Node 22.13 o más nuevo para empaquetar (tenés ${process.version}).\n`,
  );
  process.exit(1);
}

// 2) Server empaquetado en un solo archivo.
execFileSync('pnpm', ['--filter', '@lolcoach/server', 'bundle'], {
  cwd: root,
  stdio: 'inherit',
  shell: true,
});
mkdirSync(`${tauriDir}resources`, { recursive: true });
copyFileSync(`${root}apps/server/dist/server.mjs`, `${tauriDir}resources/server.mjs`);
// La carpeta de la web (se llena al exportar la web) tiene que existir para que Tauri encuentre `resources/web/**/*`.
mkdirSync(`${tauriDir}resources/web`, { recursive: true });
writeFileSync(
  `${tauriDir}resources/web/placeholder.txt`,
  'La web exportada se copia acá al armar el instalador.\n',
);

// 3) El Node actual, con el nombre de la plataforma destino.
const triple =
  process.env.TAURI_TARGET_TRIPLE ??
  /host: (.+)/.exec(execFileSync('rustc', ['-vV'], { encoding: 'utf8' }))?.[1]?.trim();
if (!triple) {
  process.stderr.write(
    'No pude saber la plataforma destino (¿está instalado Rust?). Definí TAURI_TARGET_TRIPLE.\n',
  );
  process.exit(1);
}
const ext = triple.includes('windows') ? '.exe' : '';
mkdirSync(`${tauriDir}binaries`, { recursive: true });
const dest = `${tauriDir}binaries/node-${triple}${ext}`;
copyFileSync(process.execPath, dest);
if (!ext) chmodSync(dest, 0o755);
if (!existsSync(dest)) process.exit(1);
process.stdout.write(
  `Sidecar listo: server.mjs + node-${triple}${ext} (Node ${process.version})\n`,
);
