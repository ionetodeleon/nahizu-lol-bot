import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import pino from 'pino';
import { afterEach, describe, expect, it } from 'vitest';
import { AccessStore } from '../src/access/store';
import { buildApp } from '../src/app';
import { loadConfig } from '../src/config';
import { DdragonClient } from '../src/ddragon/client';
import { DdragonService } from '../src/ddragon/service';
import { LogRing } from '../src/telemetry/logbuf';
import { scrub } from '../src/telemetry/scrub';
import { Telemetry } from '../src/telemetry/telemetry';
import { fakeFetch } from './fixtures/ddragon';

const dirs: string[] = [];
afterEach(async () => {
  await Promise.all(dirs.splice(0).map((d) => fs.rm(d, { recursive: true, force: true })));
});
const tmp = async () => {
  const d = await fs.mkdtemp(path.join(os.tmpdir(), 'fb-'));
  dirs.push(d);
  return d;
};

/** Sesión del proxy ya canjeada, con un fetch que anota lo que sale. */
async function signedIn(status = 200) {
  const dir = await tmp();
  const calls: Array<{ url: string; auth: string | null; body: unknown }> = [];
  const f = (async (url: string | URL | Request, init?: RequestInit) => {
    const u = String(url);
    if (u.endsWith('/api/auth/redeem'))
      return new Response(JSON.stringify({ token: 'nzs_abc', name: 'Juan' }), { status: 200 });
    calls.push({
      url: u,
      auth: new Headers(init?.headers).get('authorization'),
      body: JSON.parse(String(init?.body ?? 'null')),
    });
    return new Response('{}', { status });
  }) as typeof fetch;
  const access = new AccessStore(path.join(dir, 'a.json'), 'proxy', 'https://p.test', f, '0.8.1');
  await access.redeem('NAHIZU-ABCD-EFGH');
  return { access, calls, dir };
}

describe('scrub', () => {
  it('quita Riot ID, puuid, tokens, códigos, keys y rutas de usuario', () => {
    const puuid = 'a'.repeat(78);
    const out = scrub(
      `Nahizu#LAS1 ${puuid} nzs_abc123 NAHIZU-ABCD-EFGH RGAPI-1234-abcd gsk_xyz C:\\Users\\Juan\\app /home/juan/x`,
    );
    expect(out).not.toMatch(/Nahizu|LAS1|aaaa|nzs_abc|ABCD-EFGH|RGAPI|gsk_|Juan|juan/);
    expect(out).toContain('[riot-id]');
    expect(out).toContain('[puuid]');
  });
});

describe('LogRing', () => {
  it('guarda solo las últimas líneas', () => {
    const r = new LogRing(3);
    for (let i = 0; i < 10; i++) r.write(`línea ${i}\n`);
    expect(r.tail()).toEqual(['línea 7', 'línea 8', 'línea 9']);
  });
});

describe('AccessStore.post', () => {
  it('manda el token y la versión; sin sesión no sale nada', async () => {
    const { access, calls } = await signedIn();
    expect(await access.post('/api/metrics', { events: [] })).toBe(true);
    expect(calls[0]).toMatchObject({ url: 'https://p.test/api/metrics', auth: 'Bearer nzs_abc' });
    access.signOut();
    expect(await access.post('/api/metrics', {})).toBe(false);
    expect(calls).toHaveLength(1);
  });
  it('un 401 descarta la sesión', async () => {
    const { access } = await signedIn(401);
    expect(await access.post('/api/metrics', {})).toBe(false);
    expect(access.status().signedIn).toBe(false);
  });
});

describe('Telemetry', () => {
  it('junta contadores y los manda juntos; apagada no manda nada', async () => {
    const { access, calls } = await signedIn();
    let on = true;
    const t = new Telemetry(access, () => on, 60_000);
    t.note('game', 'analyzed');
    t.note('mode', 'ARAM');
    t.note('feature', 'voice');
    t.note('feature', 'voice');
    await t.flush();
    const body = calls[0]!.body as { events: Array<{ type: string; key: string; n: number }> };
    expect(body.events).toContainEqual({ type: 'feature', key: 'voice', n: 2 });
    expect(body.events).toContainEqual({ type: 'mode', key: 'aram', n: 1 });
    on = false;
    t.note('game', 'analyzed');
    await t.flush();
    expect(calls).toHaveLength(1);
  });
  it('si falla el envío, reintenta después', async () => {
    const { access } = await signedIn(500);
    const t = new Telemetry(access, () => true, 60_000);
    t.note('game', 'analyzed');
    expect(await t.flush()).toBe(false);
    expect(t.size()).toBe(1);
  });
  it('solo cuenta en modo proxy', () => {
    const t = new Telemetry(undefined, () => true);
    t.note('game', 'analyzed');
    expect(t.size()).toBe(0);
  });
});

describe('POST /api/feedback', () => {
  async function app(access: AccessStore, lines: string[]) {
    const dataDir = await tmp();
    const log = pino({ level: 'silent' });
    const ddragon = new DdragonService({
      dataDir,
      locales: ['es_MX', 'en_US'],
      log,
      client: new DdragonClient({ fetch: fakeFetch().fetch, retries: 0 }),
    });
    await ddragon.refresh();
    return buildApp({
      config: loadConfig({ DATA_DIR: dataDir }),
      log,
      ddragon,
      access,
      logTail: () => lines,
    });
  }

  it('manda al proxy el texto, el estado y el log SIN datos personales', async () => {
    const { access, calls } = await signedIn();
    const { app: a } = await app(access, ['jugó Nahizu#LAS1 con nzs_abc']);
    const res = await a.inject({
      method: 'POST',
      url: '/api/feedback',
      payload: { text: 'No importa las runas', category: 'bug' },
    });
    expect(res.statusCode).toBe(200);
    const sent = calls.at(-1)!;
    expect(sent.url).toBe('https://p.test/api/feedback');
    const b = sent.body as { text: string; log: string; state: string; appVersion: string };
    expect(b.text).toBe('No importa las runas');
    expect(b.log).not.toMatch(/Nahizu|nzs_abc/);
    expect(JSON.parse(b.state)).toMatchObject({ version: '0.8.1' });
    expect(b.appVersion).toBe('0.8.1');
  });
  it('rechaza texto vacío y la captura que no es imagen', async () => {
    const { access, calls } = await signedIn();
    const { app: a } = await app(access, []);
    const empty = await a.inject({ method: 'POST', url: '/api/feedback', payload: { text: ' ' } });
    expect(empty.statusCode).toBe(400);
    await a.inject({
      method: 'POST',
      url: '/api/feedback',
      payload: { text: 'algo falla', screenshot: 'data:text/html;base64,AAAA' },
    });
    expect((calls.at(-1)!.body as { screenshot?: string }).screenshot).toBeUndefined();
  });
  it('sin sesión del proxy no existe el envío', async () => {
    const { access } = await signedIn();
    access.signOut();
    const { app: a } = await app(access, []);
    const res = await a.inject({
      method: 'POST',
      url: '/api/feedback',
      payload: { text: 'hola hola' },
    });
    expect(res.statusCode).toBe(400);
  });
});
