// Genera las ESCENAS del tour de introducción: estados reales (los mismos eventos que manda el server) tomados del simulador.
// Uso (con `pnpm dev:mock` corriendo): cd apps/server && npx tsx scripts/gen-tour-scenes.ts
import { writeFileSync } from 'node:fs';
import { WebSocket } from 'ws';
import { ServerEvent } from '@lolcoach/shared';
import { INITIAL, applyServerEvent, type ServerState } from '../../web/lib/serverState';

const HTTP = 'http://localhost:4000';
const post = (body: unknown) =>
  fetch(`${HTTP}/api/dev/control`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

let state: ServerState = INITIAL;
let seq = 0;
const ws = new WebSocket('ws://localhost:4000/ws');
ws.on('message', (raw) => {
  const p = ServerEvent.safeParse(JSON.parse(String(raw)));
  if (p.success) state = applyServerEvent(state, p.data, () => seq++);
});
await new Promise((r) => ws.once('open', r));
await sleep(800);

const scenes: Record<string, unknown> = {};
const take = (name: string) => {
  const { serverUp: _u, settings: _s, mock: _m, connections: _c, ...rest } = state;
  void _u;
  void _s;
  void _m;
  void _c;
  scenes[name] = JSON.parse(JSON.stringify(rest));
};

async function champ(name: string, scenario: string, step: number) {
  await post({ action: 'load', name: scenario });
  await post({ action: 'phase', phase: 'ChampSelect' });
  await post({ action: 'csStep', step });
  await sleep(2500);
  take(name);
}
async function game(name: string, scenario: string, t: number) {
  await post({ action: 'load', name: scenario });
  await post({ action: 'phase', phase: 'InProgress' });
  await post({ action: 'advance', t });
  await sleep(2500);
  take(name);
}
await champ('champ_select', 'samira-champ-select', 3);
await champ('champ_select_jungle', 'leesin-jungla-champ-select', 3);
await game('in_game', 'samira-sin-saltos', 840);
await game('in_game_complete', 'build-completa-intercambios', 1500);
await game('in_game_caos', 'caos-aumentos-ofrecidos', 300);
await game('in_game_arena', 'arena-aumentos-tier-list', 300);
await post({ action: 'phase', phase: 'EndOfGame' });
await sleep(800);
take('post_game');
ws.close();

writeFileSync(
  new URL('../../web/lib/tour/scenes.generated.json', import.meta.url),
  JSON.stringify(scenes),
);
console.log('Escenas:', Object.keys(scenes).join(', '));
