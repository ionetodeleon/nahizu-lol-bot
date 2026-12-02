// Exporta la web como archivos estáticos (`out/`) para la app de escritorio: `NEXT_EXPORT=1 next build`.
import { spawnSync } from 'node:child_process';
import process from 'node:process';

const r = spawnSync('next', ['build'], {
  stdio: 'inherit',
  shell: true,
  env: { ...process.env, NEXT_EXPORT: '1' },
});
process.exit(r.status ?? 1);
