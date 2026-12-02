import fs from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { ConnectionState, LiveSnapshot } from '@lolcoach/shared';
import { loadConfig } from '../src/config';
import { LiveClientService } from '../src/liveclient/service';
import { startFakeLive, type FakeLive } from './helpers/fake-live';

const frame = (
  JSON.parse(
    fs.readFileSync(
      path.join(loadConfig({}).fixturesDir, 'livegame', 'yone-mid-vs-ap.json'),
      'utf8',
    ),
  ) as { frames: Array<{ allgamedata: unknown }> }
).frames[3]!.allgamedata;

const log = { info() {}, warn() {}, debug() {} };
let fake: FakeLive | undefined;
let svc: LiveClientService | undefined;
afterEach(async () => {
  await svc?.stop();
  await fake?.close();
  fake = svc = undefined;
});

const until = async (cond: () => boolean, ms = 3000) => {
  const t = Date.now();
  while (!cond()) {
    if (Date.now() - t > ms) throw new Error('timeout');
    await new Promise((r) => setTimeout(r, 10));
  }
};

function setup(maxSilentFailures?: number) {
  const rec = { status: [] as ConnectionState[], snaps: [] as LiveSnapshot[], resets: 0 };
  svc = new LiveClientService({
    port: fake!.port,
    log,
    intervalMs: 15,
    ...(maxSilentFailures ? { maxSilentFailures } : {}),
    handlers: {
      onStatus: (s) => rec.status.push(s),
      onSnapshot: (s) => rec.snaps.push(s),
      onReset: () => rec.resets++,
    },
  });
  return rec;
}

describe('LiveClientService', () => {
  it('no consulta nada mientras no esté activo (fuera de InProgress)', async () => {
    fake = await startFakeLive();
    setup();
    await new Promise((r) => setTimeout(r, 80));
    expect(fake.hits()).toBe(0);
  });

  it('pantalla de carga (404) = "conectando", no falla; luego conecta y entrega snapshots', async () => {
    fake = await startFakeLive();
    const rec = setup();
    svc!.setActive(true);
    await until(() => fake!.hits() >= 3);
    expect(rec.status).toEqual(['connecting']); // sin "disconnected" durante la carga
    expect(rec.snaps).toHaveLength(0);

    fake.respond = { status: 200, body: frame };
    await until(() => rec.snaps.length >= 2);
    expect(rec.status.at(-1)).toBe('connected');
    expect(rec.snaps[0]!.activePlayer.name).toBe('Mock#LAS');
  });

  it('200 con datos incompletos también cuenta como cargando', async () => {
    fake = await startFakeLive();
    fake.respond = { status: 200, body: { activePlayer: {}, allPlayers: [] } };
    const rec = setup();
    svc!.setActive(true);
    await until(() => fake!.hits() >= 3);
    expect(rec.snaps).toHaveLength(0);
    expect(rec.status).toEqual(['connecting']);
  });

  it('al salir de la partida deja de consultar, hace reset y vuelve a "idle"', async () => {
    fake = await startFakeLive();
    fake.respond = { status: 200, body: frame };
    const rec = setup();
    svc!.setActive(true);
    await until(() => rec.snaps.length >= 1);
    svc!.setActive(false);
    expect(rec.resets).toBe(1);
    expect(rec.status.at(-1)).toBe('idle');
    const hits = fake.hits();
    await new Promise((r) => setTimeout(r, 80));
    expect(fake.hits()).toBeLessThanOrEqual(hits + 1); // a lo sumo una en vuelo
  });

  it('tras muchos fallos seguidos pasa a "disconnected" y se recupera solo', async () => {
    fake = await startFakeLive();
    const rec = setup(3);
    svc!.setActive(true);
    await until(() => rec.status.includes('disconnected'));
    fake.respond = { status: 200, body: frame };
    await until(() => rec.status.at(-1) === 'connected');
  });

  it('el cliente HTTPS acepta el certificado autofirmado solo a través de su Agent', async () => {
    fake = await startFakeLive();
    await expect(
      fetch(`https://127.0.0.1:${fake.port}/liveclientdata/allgamedata`),
    ).rejects.toThrow();
  });
});
