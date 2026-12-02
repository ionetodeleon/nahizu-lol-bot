/**
 * `pnpm record [--name <nombre>] [--interval <ms>] [--keep-names]`
 *
 * Con el juego abierto, graba snapshots REALES a `fixtures/` para usarlos luego con `MOCK=1`:
 *  - champselect/<nombre>.json  → sesiones crudas de `/lol-champ-select/v1/session` (solo cuando cambian)
 *  - livegame/<nombre>.json     → `allgamedata` cada `--interval` ms (por defecto 5000) mientras la fase sea InProgress
 * Anonimiza nombres/ids de personas salvo `--keep-names`. Ctrl+C guarda lo grabado y sale.
 */
import fs from 'node:fs';
import path from 'node:path';
import { loadConfig } from '../config';
import { resolveCredentials, type LcuCredentials } from '../lcu/credentials';
import { toGameflowPhase } from '../lcu/gameflow';
import { LcuHttp } from '../lcu/http';
import { LcuSocket, type LcuEvent } from '../lcu/ws';
import { LiveClientHttp } from '../liveclient/http';
import { anonymizeAllGameData, anonymizeChampSelect } from './anonymize';

const out = (s: string) => process.stdout.write(`${s}\n`);
const argv = process.argv.slice(2);
const flag = (name: string) => argv.includes(`--${name}`);
const opt = (name: string) => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 ? argv[i + 1] : undefined;
};

const config = loadConfig();
const intervalMs = Math.max(1000, Number(opt('interval') ?? 5000));
const keepNames = flag('keep-names');
const stamp = () => new Date().toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 15);

interface Rec {
  name: string;
  t0: number;
  champ: Array<{ atMs: number; session: unknown }>;
  live: Array<{ atMs: number; allgamedata: unknown }>;
}
let rec: Rec | undefined;
let lastChamp = '';
let liveTimer: ReturnType<typeof setInterval> | undefined;
let phase = 'None';

function start(): Rec {
  rec ??= { name: opt('name') ?? `recorded-${stamp()}`, t0: Date.now(), champ: [], live: [] };
  return rec;
}

function save(): void {
  if (!rec) return;
  const write = (sub: string, body: unknown) => {
    const dir = path.join(config.fixturesDir, sub);
    fs.mkdirSync(dir, { recursive: true });
    const file = path.join(dir, `${rec!.name}.json`);
    fs.writeFileSync(file, `${JSON.stringify(body)}\n`);
    out(`  ✓ ${path.relative(process.cwd(), file)}`);
  };
  const description = `Grabado con pnpm record el ${new Date(rec.t0).toISOString()}${keepNames ? ' (con nombres)' : ' (anonimizado)'}.`;
  if (rec.champ.length) write('champselect', { name: rec.name, description, frames: rec.champ });
  if (rec.live.length) write('livegame', { name: rec.name, description, frames: rec.live });
  if (!rec.champ.length && !rec.live.length) out('  (nada que guardar todavía)');
  rec = undefined;
  lastChamp = '';
}

function onEvent(ev: LcuEvent, live: LiveClientHttp): void {
  if (ev.uri === '/lol-gameflow/v1/gameflow-phase') {
    const next = toGameflowPhase(ev.data);
    out(`Fase: ${phase} → ${next}`);
    const was = phase;
    phase = next;
    if (next === 'InProgress' && was !== 'InProgress') {
      start();
      out(`● Grabando la partida cada ${intervalMs} ms…`);
      liveTimer = setInterval(() => {
        const r = start();
        live.allGameData().then(
          (raw) =>
            r.live.push({
              atMs: Date.now() - r.t0,
              allgamedata: anonymizeAllGameData(raw, keepNames),
            }),
          () => {}, // pantalla de carga: todavía no responde
        );
      }, intervalMs);
    } else if (was === 'InProgress' && next !== 'InProgress') {
      clearInterval(liveTimer);
      out('■ Fin de la partida, guardando…');
      save();
    }
  } else if (ev.uri === '/lol-champ-select/v1/session' && ev.eventType !== 'Delete') {
    const session = anonymizeChampSelect(ev.data);
    const key = JSON.stringify(session);
    if (key === lastChamp) return;
    lastChamp = key;
    const r = start();
    r.champ.push({ atMs: Date.now() - r.t0, session });
  }
}

out(`Esperando al cliente de LoL (lockfile: ${config.lockfilePath})… Ctrl+C para guardar y salir.`);
let creds: LcuCredentials | undefined;
while (!creds) {
  creds = await resolveCredentials({ lockfilePath: config.lockfilePath });
  if (!creds) await new Promise((r) => setTimeout(r, 2000));
}
const http = new LcuHttp(creds);
const live = new LiveClientHttp(config.liveClientPort);
phase = toGameflowPhase(await http.get('/lol-gameflow/v1/gameflow-phase'));
out(
  `Cliente conectado (fase actual: ${phase}). ${keepNames ? 'ATENCIÓN: se guardarán nombres reales.' : 'Los nombres se anonimizan.'}`,
);
if (phase === 'InProgress') {
  // Ya hay una partida en curso: tratarlo como si recién hubiera empezado.
  phase = 'None';
  onEvent(
    { uri: '/lol-gameflow/v1/gameflow-phase', eventType: 'Update', data: 'InProgress' },
    live,
  );
}

const socket = new LcuSocket(creds, {
  onEvent: (e) => onEvent(e, live),
  onClose: () => {
    out('El cliente se cerró.');
    finish();
  },
});
await socket.connect();

function finish(): void {
  clearInterval(liveTimer);
  save();
  socket.close();
  process.exit(0);
}
process.on('SIGINT', finish);
