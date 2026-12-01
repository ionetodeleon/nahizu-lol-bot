import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type {
  ChampSelectState,
  ConnectionState,
  GameflowPhase,
  SummonerInfo,
} from '@lolcoach/shared';
import { LcuApi } from '../src/lcu/api';
import { LcuHttp, LcuHttpError } from '../src/lcu/http';
import { LcuService } from '../src/lcu/service';
import { SUMMONER_RAW, startFakeLcu, type FakeLcu } from './helpers/fake-lcu';

const log = { info() {}, warn() {}, debug() {}, error() {} };
let dir: string;
let lockfile: string;
const fakes: FakeLcu[] = [];
const services: LcuService[] = [];

beforeEach(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'lcu-'));
  lockfile = path.join(dir, 'lockfile');
});
afterEach(async () => {
  await Promise.all(services.splice(0).map((s) => s.stop()));
  await Promise.all(fakes.splice(0).map((f) => f.close()));
  await fs.rm(dir, { recursive: true, force: true });
});

async function fake(phase = 'None'): Promise<FakeLcu> {
  const f = await startFakeLcu();
  fakes.push(f);
  f.routes.set('/lol-gameflow/v1/gameflow-phase', phase);
  f.routes.set('/lol-summoner/v1/current-summoner', SUMMONER_RAW);
  return f;
}
const writeLockfile = (f: FakeLcu) =>
  fs.writeFile(lockfile, `LeagueClient:999:${f.port}:${f.password}:https`);

async function until(cond: () => boolean, ms = 4000): Promise<void> {
  const start = Date.now();
  while (!cond()) {
    if (Date.now() - start > ms) throw new Error('timeout esperando condición');
    await new Promise((r) => setTimeout(r, 10));
  }
}

function harness() {
  const rec = {
    status: [] as ConnectionState[],
    phases: [] as GameflowPhase[],
    summoner: undefined as SummonerInfo | null | undefined,
    champ: undefined as ChampSelectState | null | undefined,
  };
  const service = new LcuService({
    lockfilePath: lockfile,
    log,
    platform: 'linux', // sin fallback de PowerShell
    backoff: { minMs: 20, maxMs: 60 },
    handlers: {
      onStatus: (s) => rec.status.push(s),
      onPhase: (p) => rec.phases.push(p),
      onSummoner: (s) => (rec.summoner = s),
      onChampSelect: (c) => (rec.champ = c),
    },
  });
  services.push(service);
  return { rec, service, last: () => rec.status.at(-1) };
}

describe('LcuHttp', () => {
  it('acepta el certificado autofirmado solo a través de su Agent (no global)', async () => {
    const f = await fake();
    // fetch global NO debe confiar en el certificado:
    await expect(
      fetch(`https://127.0.0.1:${f.port}/lol-gameflow/v1/gameflow-phase`),
    ).rejects.toThrow();
    // el cliente de la LCU sí, con auth Basic riot:<password>:
    const http = new LcuHttp(f);
    expect(await http.get('/lol-gameflow/v1/gameflow-phase')).toBe('None');
    await http.close();
  });

  it('contraseña incorrecta → LcuHttpError 401; ruta inexistente → 404', async () => {
    const f = await fake();
    const bad = new LcuHttp({ port: f.port, password: 'mala' });
    await expect(bad.get('/x')).rejects.toMatchObject({ status: 401 });
    await bad.close();
    const http = new LcuHttp(f);
    await expect(http.get('/no-existe')).rejects.toBeInstanceOf(LcuHttpError);
    await expect(new LcuApi(http).champSelect()).resolves.toBeNull();
    await http.close();
  });
});

describe('LcuService', () => {
  it('sin lockfile queda desconectado (cliente cerrado) y no falla', async () => {
    const { service, last } = harness();
    service.start();
    await new Promise((r) => setTimeout(r, 120));
    expect(last()).toBe('disconnected');
  });

  it('con el cliente abierto: se conecta y entrega estado inicial', async () => {
    const f = await fake('Lobby');
    await writeLockfile(f);
    const { service, rec, last } = harness();
    service.start();
    await until(() => last() === 'connected');
    expect(rec.phases.at(-1)).toBe('Lobby');
    expect(rec.summoner).toMatchObject({ gameName: 'Ione', tagLine: 'LAS', summonerLevel: 321 });
    expect(rec.champ).toBeNull();
    expect(service.api).not.toBeNull();
    await until(() => f.subscribers() === 1); // mandó [5,"OnJsonApiEvent"]
  });

  it('sigue cambios de fase y champ select por WebSocket (sin polling)', async () => {
    const f = await fake();
    await writeLockfile(f);
    const { service, rec, last } = harness();
    service.start();
    await until(() => last() === 'connected' && f.subscribers() === 1);

    f.push('/lol-gameflow/v1/gameflow-phase', 'ChampSelect');
    await until(() => rec.phases.at(-1) === 'ChampSelect');

    const session = {
      localPlayerCellId: 0,
      timer: { phase: 'BAN_PICK' },
      myTeam: [{ cellId: 0, championId: 0, championPickIntent: 777, assignedPosition: 'MIDDLE' }],
      theirTeam: [],
      actions: [[{ actorCellId: 0, championId: 777, completed: true, type: 'pick' }]],
    };
    f.push('/lol-champ-select/v1/session', session, 'Create');
    await until(() => rec.champ?.myChampionId === 777);
    expect(rec.champ?.myChampionLocked).toBe(true);

    f.push('/lol-champ-select/v1/session', session, 'Delete');
    await until(() => rec.champ === null);
  });

  it('no re-emite champ select idéntico', async () => {
    const f = await fake();
    await writeLockfile(f);
    let emitted = 0;
    let connected = false;
    const service = new LcuService({
      lockfilePath: lockfile,
      log,
      platform: 'linux',
      backoff: { minMs: 20, maxMs: 60 },
      handlers: {
        onStatus: (st) => (connected = st === 'connected'),
        onPhase() {},
        onSummoner() {},
        onChampSelect: () => emitted++,
      },
    });
    services.push(service);
    service.start();
    await until(() => connected && f.subscribers() === 1);
    const base = emitted;
    const s = {
      localPlayerCellId: 0,
      myTeam: [{ cellId: 0, championId: 1 }],
      theirTeam: [],
      actions: [],
    };
    for (let i = 0; i < 5; i++) f.push('/lol-champ-select/v1/session', s);
    await until(() => emitted > base);
    await new Promise((r) => setTimeout(r, 60));
    expect(emitted).toBe(base + 1);
  });

  it('el cliente se cierra → desconectado; reabre en otro puerto → reconecta solo', async () => {
    const f1 = await fake('InProgress');
    await writeLockfile(f1);
    const { service, rec, last } = harness();
    service.start();
    await until(() => last() === 'connected');

    await f1.close(); // el cliente se cerró (el lockfile queda viejo, como si el archivo no se hubiera limpiado)
    await until(() => last() === 'disconnected');
    expect(rec.phases.at(-1)).toBe('None');
    expect(rec.summoner).toBeNull();

    await fs.rm(lockfile); // el cliente borra el lockfile al cerrar
    const f2 = await fake('Lobby'); // reabre con otro puerto/contraseña
    await new Promise((r) => setTimeout(r, 80));
    await writeLockfile(f2);
    await until(() => last() === 'connected');
    expect(rec.phases.at(-1)).toBe('Lobby');
    expect(rec.summoner?.gameName).toBe('Ione');
  });

  it('cliente abierto pero sin sesión: conecta con invocador null y lo toma al loguearse', async () => {
    const f = await fake('None');
    f.routes.delete('/lol-summoner/v1/current-summoner'); // 404 hasta loguear
    await writeLockfile(f);
    const { service, rec, last } = harness();
    service.start();
    await until(() => last() === 'connected' && f.subscribers() === 1);
    expect(rec.summoner).toBeNull();

    f.routes.set('/lol-summoner/v1/current-summoner', SUMMONER_RAW);
    f.push('/lol-gameflow/v1/gameflow-phase', 'Lobby');
    await until(() => rec.summoner?.gameName === 'Ione');
  });

  it('lockfile corrupto no rompe el loop', async () => {
    await fs.writeFile(lockfile, 'basura');
    const { service, last } = harness();
    service.start();
    await new Promise((r) => setTimeout(r, 100));
    expect(last()).toBe('disconnected');
    const f = await fake();
    await writeLockfile(f);
    await until(() => last() === 'connected');
  });
});
