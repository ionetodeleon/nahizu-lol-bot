import { afterEach, describe, expect, it } from 'vitest';
import { loadConfig } from '../src/config';
import { openMemoryDb } from '../src/db';
import { setupRiot } from '../src/riot/setup';
import { StateStore } from '../src/state';
import { startFakeRiot, type FakeRiot } from './helpers/fake-riot';

let fake: FakeRiot | undefined;
afterEach(async () => {
  await fake?.close();
  fake = undefined;
});
const log = { debug() {}, warn() {} };

async function run(apiKey: string | undefined, route?: Parameters<FakeRiot['routes']['set']>[1]) {
  fake = await startFakeRiot();
  if (route) fake.routes.set('/lol/status/v4/platform-data', route);
  const state = new StateStore(loadConfig({ RIOT_API_KEY: apiKey ?? '' }));
  const runtime = await setupRiot({
    apiKey,
    platform: 'la2',
    db: openMemoryDb(),
    state,
    log,
    overrides: {
      baseUrl: () => `http://127.0.0.1:${fake!.port}`,
      retry: { maxServerErrors: 0, max429: 0, baseDelayMs: 1 },
    },
  });
  await runtime?.verified;
  return { state, runtime };
}

describe('setupRiot (estado del indicador "Riot API")', () => {
  it('sin key: desactivado y sin cliente', async () => {
    const { state, runtime } = await run(undefined);
    expect(runtime).toBeUndefined();
    expect(state.connections.riotApi).toBe('disabled');
  });

  it('key inicial "lista" y, verificada, "connected"', async () => {
    const state = new StateStore(loadConfig({ RIOT_API_KEY: 'k' }));
    expect(state.connections.riotApi).toBe('configured');
    const { state: after, runtime } = await run('k', { id: 'LA2' });
    expect(after.connections.riotApi).toBe('connected');
    expect(runtime?.client.stats.requests).toBe(1);
    expect(fake!.log[0]?.url).toBe('/lol/status/v4/platform-data');
  });

  it('key rechazada (403): "disconnected", pero la app sigue funcionando', async () => {
    const { state, runtime } = await run('mala', () => ({ status: 403 }));
    expect(state.connections.riotApi).toBe('disconnected');
    expect(runtime).toBeDefined();
  });

  it('caída de red o 5xx al verificar: no lanza y queda en "disconnected" (no «conectando» para siempre)', async () => {
    const { state } = await run('k', () => ({ status: 503 }));
    expect(state.connections.riotApi).toBe('disconnected');
  });
});
