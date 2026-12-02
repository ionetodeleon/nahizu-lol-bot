import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import pino from 'pino';
import { afterEach, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app';
import { loadConfig } from '../src/config';
import { DdragonClient } from '../src/ddragon/client';
import { DdragonService } from '../src/ddragon/service';
import { fakeFetch } from './fixtures/ddragon';

const log = pino({ level: 'silent' });
const dirs: string[] = [];
afterEach(async () => {
  await Promise.all(dirs.splice(0).map((d) => fs.rm(d, { recursive: true, force: true })));
});

async function setup(env: Record<string, string> = {}) {
  const dataDir = await fs.mkdtemp(path.join(os.tmpdir(), 'app-'));
  dirs.push(dataDir);
  const config = loadConfig({ DATA_DIR: dataDir, ...env });
  const ddragon = new DdragonService({
    dataDir,
    locales: ['es_MX', 'en_US'],
    log,
    client: new DdragonClient({ fetch: fakeFetch().fetch, retries: 0 }),
  });
  await ddragon.refresh();
  return buildApp({ config, log, ddragon });
}

describe('server', () => {
  it('GET /api/health informa conexiones y Data Dragon', async () => {
    const { app } = await setup();
    const res = await app.inject({ method: 'GET', url: '/api/health' });
    const body = res.json();
    expect(body.ok).toBe(true);
    expect(body.connections).toMatchObject({
      lcu: 'disconnected',
      riotApi: 'disabled',
      llm: 'disabled',
    });
    expect(body.ddragon.version).toBe('15.1.1');
    await app.close();
  });

  it('sirve ítems filtrados por tipo y 404 para locales desconocidas', async () => {
    const { app } = await setup();
    const legendary = await app.inject({
      method: 'GET',
      url: '/api/ddragon/es_MX/items?kind=legendary',
    });
    expect(legendary.json().map((i: { id: number }) => i.id)).toContain(3153);
    const missing = await app.inject({ method: 'GET', url: '/api/ddragon/xx_XX/items' });
    expect(missing.statusCode).toBe(404);
    await app.close();
  });

  it('ítems: por defecto solo los comprables; ?all=1 trae TODOS y ?lite=1 los devuelve livianos (para no mostrar nunca un número pelado)', async () => {
    const { app } = await setup();
    const buyable = (
      await app.inject({ method: 'GET', url: '/api/ddragon/es_MX/items' })
    ).json() as Array<{ id: number; purchasable: boolean }>;
    expect(buyable.every((i) => i.purchasable)).toBe(true);
    expect(buyable.map((i) => i.id)).not.toContain(322065);
    const all = (
      await app.inject({ method: 'GET', url: '/api/ddragon/es_MX/items?all=1' })
    ).json() as Array<{ id: number }>;
    expect(all.map((i) => i.id)).toEqual(expect.arrayContaining([322065, 663039, 9002]));
    const lite = (
      await app.inject({ method: 'GET', url: '/api/ddragon/es_MX/items?lite=1' })
    ).json() as Array<Record<string, unknown>>;
    expect(lite.length).toBe(all.length);
    const ornn = lite.find((i) => i.id === 322065)!;
    expect(ornn).toEqual({
      id: 322065,
      name: 'Canto de Guerra (Ornn)',
      icon: expect.stringContaining('.png'),
      kind: expect.any(String),
      goldTotal: 2600,
      purchasable: false,
    });
    expect(ornn).not.toHaveProperty('description'); // liviano: sin textos largos
    await app.close();
  });

  it('en modo MOCK las conexiones de LoL quedan deshabilitadas', async () => {
    const { app } = await setup({ MOCK: '1', RIOT_API_KEY: 'abc' });
    const body = (await app.inject({ method: 'GET', url: '/api/health' })).json();
    expect(body.mock).toBe(true);
    expect(body.connections).toMatchObject({
      lcu: 'disabled',
      liveApi: 'disabled',
      riotApi: 'configured',
    });
    await app.close();
  });
});
