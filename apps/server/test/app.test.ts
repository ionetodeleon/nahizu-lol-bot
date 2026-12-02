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
