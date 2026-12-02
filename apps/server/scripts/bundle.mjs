// Empaqueta el server en UN archivo ESM (`dist/server.mjs`) que corre con `node dist/server.mjs`: es lo que la app de escritorio
// lleva como recurso y arranca con el Node que viene dentro del instalador (sidecar). Las dependencias van adentro; `node:sqlite` es del propio Node.
import { build } from 'esbuild';
import { mkdirSync } from 'node:fs';
import { fileURLToPath, URL } from 'node:url';
import process from 'node:process';

const out = fileURLToPath(new URL('../dist/server.mjs', import.meta.url));
mkdirSync(new URL('../dist/', import.meta.url), { recursive: true });

await build({
  entryPoints: [fileURLToPath(new URL('../src/index.ts', import.meta.url))],
  outfile: out,
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node22',
  sourcemap: false,
  minify: false,
  legalComments: 'none',
  logLevel: 'info',
  // Dependencias nativas opcionales de `ws` y el formateador de desarrollo: no se usan en producción.
  external: ['bufferutil', 'utf-8-validate', 'pino-pretty'],
  // Algunas dependencias son CommonJS y usan `require`/`__dirname`: se proveen dentro del bundle ESM.
  banner: {
    js: [
      "import { createRequire as __nahizuCreateRequire } from 'node:module';",
      "import { fileURLToPath as __nahizuFileURLToPath } from 'node:url';",
      "import { dirname as __nahizuDirname } from 'node:path';",
      'const require = __nahizuCreateRequire(import.meta.url);',
      'const __filename = __nahizuFileURLToPath(import.meta.url);',
      'const __dirname = __nahizuDirname(__filename);',
    ].join('\n'),
  },
});
process.stdout.write(`Server empaquetado en ${out}\n`);
