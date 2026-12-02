#!/usr/bin/env node
/**
 * `pnpm dev:mock` — levanta el SIMULADOR: server (puerto 4000) + web (puerto 3000) con escenarios de `fixtures/scenarios`,
 * Data Dragon offline (`fixtures/ddragon`), meta sintética, cliente de LoL falso e IA falsa. No toca el juego, tus keys ni tu base real
 * (usa `data-sim/`). Se controla desde http://localhost:3000/dev y la app se ve en http://localhost:3000.
 * Funciona igual en Windows, macOS y Linux (sin `cross-env`).
 */
import { spawn } from 'node:child_process';
import process from 'node:process';

const env = {
  ...process.env,
  MOCK: '1',
  SIM: '1',
  DDRAGON_OFFLINE: '1',
  DATA_DIR: process.env.DATA_DIR ?? './data-sim',
  RIOT_API_KEY: '',
  LLM_API_KEY: '',
  META_IMPORT: '0',
  NEXT_PUBLIC_SIM: '1',
};
const run = (name, args) => {
  const p = spawn('pnpm', args, { env, stdio: 'inherit', shell: process.platform === 'win32' });
  p.on('exit', (code) => {
    process.stdout.write(`[${name}] terminó (${code ?? 'señal'})\n`);
    process.exit(code ?? 0);
  });
  return p;
};
process.stdout.write(
  '\nSimulador de Nahizu Sensei\n  Controles : http://localhost:3000/dev\n  La app    : http://localhost:3000\n  (Ctrl+C para salir)\n\n',
);
const children = [
  run('server', ['--filter', '@lolcoach/server', 'dev']),
  run('web', ['--filter', '@lolcoach/web', 'dev']),
];
for (const sig of ['SIGINT', 'SIGTERM'])
  process.on(sig, () => {
    for (const c of children) c.kill();
    process.exit(0);
  });
