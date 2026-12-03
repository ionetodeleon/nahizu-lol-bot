// Simula el build de Vercel del proxy: copia SOLO `apps/proxy` a una carpeta temporal (sin el resto del monorepo) y corre `tsc`.
// Los tests (vitest) no forman parte del build de Vercel y se dejan afuera. Si el tsconfig depende de archivos de afuera (`extends` hacia la raíz), acá falla igual que en Vercel.
import { cpSync, mkdtempSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import process from 'node:process';
import { Console } from 'node:console';

const console = new Console(process.stdout, process.stderr);

const root = resolve(import.meta.dirname, '..');
const src = join(root, 'apps/proxy');
const dir = mkdtempSync(join(tmpdir(), 'proxy-iso-'));
try {
  cpSync(src, dir, { recursive: true, filter: (p) => !p.includes('node_modules') && !p.includes('/test') });
  // Dependencias: las mismas que instala Vercel (las del proxy + los tipos de la raíz).
  symlinkSync(join(src, 'node_modules'), join(dir, 'node_modules'));
  const rootNm = join(root, 'node_modules');
  const tsc = join(root, 'node_modules/.bin/tsc');
  const r = spawnSync(tsc, ['--noEmit', '-p', 'tsconfig.json', '--typeRoots', join(rootNm, '@types')], {
    cwd: dir,
    stdio: 'inherit',
  });
  if (r.status !== 0) {
    console.error('\n✗ El proxy no compila AISLADO (como en Vercel). Revisá que apps/proxy/tsconfig.json no use `extends` hacia afuera.');
    process.exit(1);
  }
  console.log('✓ El proxy compila aislado (como en Vercel).');
} finally {
  rmSync(dir, { recursive: true, force: true });
}
