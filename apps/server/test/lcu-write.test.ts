import { afterEach, describe, expect, it } from 'vitest';
import { LcuApi } from '../src/lcu/api';
import { LcuHttp, LcuHttpError } from '../src/lcu/http';
import { allowedOrigins, buildApp } from '../src/app';
import { loadConfig } from '../src/config';
import { startFakeLcu, type FakeLcu } from './helpers/fake-lcu';

let fake: FakeLcu | undefined;
afterEach(async () => {
  await fake?.close();
  fake = undefined;
});

describe('escrituras en la LCU quedan en el log con la respuesta', () => {
  it('el PATCH de hechizos llega con spell1Id/spell2Id y se traza estado y cuerpo', async () => {
    fake = await startFakeLcu();
    fake.routes.set('/lol-champ-select/v1/session/my-selection', { spell1Id: 14, spell2Id: 4 });
    const traces: Array<{ method: string; path: string; status: number; body: string }> = [];
    const http = new LcuHttp(fake, (e) => traces.push(e));
    const api = new LcuApi(http);
    await api.setMySelection({ spell1Id: 14, spell2Id: 4 });
    expect(fake.requests.at(-1)).toMatchObject({
      method: 'PATCH',
      url: '/lol-champ-select/v1/session/my-selection',
    });
    expect(JSON.parse(fake.requests.at(-1)!.body)).toEqual({ spell1Id: 14, spell2Id: 4 });
    expect(traces).toEqual([
      {
        method: 'PATCH',
        path: '/lol-champ-select/v1/session/my-selection',
        status: 200,
        body: '{"spell1Id":14,"spell2Id":4}',
      },
    ]);
    expect(await api.mySelection()).toEqual({ spell1Id: 14, spell2Id: 4 });
    expect(traces).toHaveLength(1); // las lecturas no se trazan
    await http.close();
  });

  it('un rechazo de la LCU trae su motivo (cuerpo) en el error y en la traza', async () => {
    fake = await startFakeLcu();
    fake.errors.set('/lol-champ-select/v1/session/my-selection', {
      status: 400,
      body: '{"message":"Invalid spell"}',
    });
    const traces: number[] = [];
    const http = new LcuHttp(fake, (e) => traces.push(e.status));
    const err = (await new LcuApi(http)
      .setMySelection({ spell1Id: 1, spell2Id: 2 })
      .catch((e: unknown) => e)) as LcuHttpError;
    expect(err).toBeInstanceOf(LcuHttpError);
    expect(err.status).toBe(400);
    expect(err.body).toContain('Invalid spell');
    expect(err.message).toContain('Invalid spell');
    expect(traces).toEqual([400]);
    await http.close();
  });

  it('un logger de traza que lanza no rompe el pedido', async () => {
    fake = await startFakeLcu();
    fake.routes.set('/x', { ok: true });
    const http = new LcuHttp(fake, () => {
      throw new Error('log roto');
    });
    await expect(http.request('PUT', '/x', { a: 1 })).resolves.toEqual({ ok: true });
    await http.close();
  });
});

describe('CORS: el PUT de settings no se bloquea según cómo abras la web', () => {
  it('equivalentes de loopback del origen configurado', () => {
    const loop = ['http://127.0.0.1:3000', 'http://[::1]:3000', 'http://localhost:3000'];
    const tauri = ['http://tauri.localhost', 'https://tauri.localhost', 'tauri://localhost'];
    expect(allowedOrigins('http://localhost:3000').sort()).toEqual([...loop, ...tauri].sort());
    expect(allowedOrigins('https://mi-dominio.com')).toEqual(['https://mi-dominio.com', ...tauri]);
  });

  it('preflight del PUT /api/settings desde http://127.0.0.1:3000 está permitido', async () => {
    const config = loadConfig({ MOCK: '1' });
    const { app } = await buildApp({
      config,
      log: {
        info() {},
        warn() {},
        error() {},
        debug() {},
        fatal() {},
        trace() {},
        child() {
          return this;
        },
        level: 'silent',
      } as never,
      ddragon: { status: () => ({ version: null }), get: () => undefined } as never,
    });
    const res = await app.inject({
      method: 'OPTIONS',
      url: '/api/settings',
      headers: {
        origin: 'http://127.0.0.1:3000',
        'access-control-request-method': 'PUT',
        'access-control-request-headers': 'content-type',
      },
    });
    expect(res.headers['access-control-allow-origin']).toBe('http://127.0.0.1:3000');
    expect(String(res.headers['access-control-allow-methods'])).toContain('PUT');
    await app.close();
  });
});
