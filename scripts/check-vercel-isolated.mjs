// Simula el build de los proyectos de Vercel (proxy, sitio y panel de admin) y verifica dos cosas:
//  1. Cada tsconfig es AUTOCONTENIDO (sin `extends`) y repite las opciones de `tsconfig.base.json`: si Vercel no encuentra el archivo base,
//     TypeScript cae a modo no estricto y los errores de narrowing aparecen recién en el deploy.
//  2. Cada proyecto compila AISLADO: se copia solo su carpeta (más lo que importa de afuera, como `apps/proxy/src` en el panel) a un
//     directorio temporal con el mismo diseño y se corre `tsc` ahí. Los tests (vitest) no forman parte del build y se dejan afuera.
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import process from 'node:process';
import { Console } from 'node:console';

const console = new Console(process.stdout, process.stderr);
// Vercel compila en Linux: esta simulación (enlaces simbólicos a node_modules) solo tiene sentido ahí; el CI de Linux la corre.
if (process.platform === 'win32') {
  console.log('· compilación aislada de Vercel: se omite en Windows (la cubre el CI de Linux).');
  process.exit(0);
}
const root = resolve(import.meta.dirname, '..');
// `node_modules/.bin/tsc` es un script de shell (en Windows, un .cmd): se corre el JS de TypeScript directo con el mismo Node.
const tsc = join(root, 'node_modules/typescript/bin/tsc');
const rootTypes = join(root, 'node_modules/@types');

/** `outside`: carpetas de afuera que ese proyecto importa y que Vercel incluye ("include files outside root"). */
const PROJECTS = [
  { dir: 'apps/proxy', outside: [] },
  { dir: 'apps/site', outside: [] },
  { dir: 'apps/admin', outside: ['apps/proxy/src'] },
];

const readJsonc = (file) =>
  JSON.parse(
    readFileSync(file, 'utf8')
      .split('\n')
      .filter((l) => !l.trim().startsWith('//'))
      .join('\n'),
  );
const base = readJsonc(join(root, 'tsconfig.base.json')).compilerOptions;

let failed = false;
const fail = (msg) => {
  console.error(`✗ ${msg}`);
  failed = true;
};

for (const p of PROJECTS) {
  const cfg = readJsonc(join(root, p.dir, 'tsconfig.json'));
  if (cfg.extends)
    fail(
      `${p.dir}/tsconfig.json usa \`extends\`: en Vercel no se encuentra y compila sin modo estricto.`,
    );
  for (const [k, v] of Object.entries(base)) {
    if (k === 'lib') continue; // cada proyecto agrega el suyo (DOM, etc.)
    if (JSON.stringify(cfg.compilerOptions?.[k]) !== JSON.stringify(v))
      fail(
        `${p.dir}/tsconfig.json: «${k}» debe ser ${JSON.stringify(v)} (igual que tsconfig.base.json).`,
      );
  }

  const tmp = mkdtempSync(join(tmpdir(), 'vercel-iso-'));
  try {
    const skip = (f) =>
      !f.includes('node_modules') && !f.includes('/test') && !f.includes('/.next');
    cpSync(join(root, p.dir), join(tmp, p.dir), { recursive: true, filter: skip });
    for (const o of p.outside) {
      mkdirSync(join(tmp, o, '..'), { recursive: true });
      cpSync(join(root, o), join(tmp, o), { recursive: true, filter: skip });
      // Sus dependencias (zod, @upstash/redis…) las instala Vercel en el monorepo: acá se enlazan las de esa app.
      const app = o.split('/').slice(0, 2).join('/');
      if (app !== p.dir)
        symlinkSync(join(root, app, 'node_modules'), join(tmp, app, 'node_modules'), 'junction');
    }
    symlinkSync(join(root, p.dir, 'node_modules'), join(tmp, p.dir, 'node_modules'), 'junction');
    const r = spawnSync(
      process.execPath,
      [tsc, '--noEmit', '-p', 'tsconfig.json', '--typeRoots', rootTypes],
      {
        cwd: join(tmp, p.dir),
        stdio: 'inherit',
      },
    );
    if (r.status !== 0) fail(`${p.dir} no compila AISLADO (como en Vercel).`);
    else console.log(`✓ ${p.dir} compila aislado (como en Vercel).`);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}
process.exit(failed ? 1 : 0);
