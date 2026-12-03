import { describe, expect, it } from 'vitest';
import { audit, readAudit, recentErrors, recordError } from '../src/audit.js';
import { loadConfig } from '../src/config.js';
import { applyControl, readControl, writeControl } from '../src/control.js';
import {
  createTicket,
  getScreenshot,
  listTickets,
  updateTicket,
  FeedbackBody,
} from '../src/feedback.js';
import { handleFeedback, handleMe, handleMetrics, handleRiot, type Deps } from '../src/handlers.js';
import { createInvite } from '../src/invites.js';
import { memoryKV } from '../src/kv.js';
import { dayLabel } from '../src/quota.js';
import { redeem } from '../src/sessions.js';
import { MetricsBody, readMetrics, weeklyActive } from '../src/telemetry.js';

function setup(env: Record<string, string> = {}) {
  const t = Date.UTC(2026, 11, 2, 15, 0, 0);
  const deps: Deps = {
    kv: memoryKV(() => t),
    cfg: loadConfig({ RIOT_API_KEY: 'RGAPI-test', LLM_API_KEY: 'gsk-test', ...env }),
    now: () => t,
    fetch: (async () => new Response('{}', { status: 200 })) as typeof fetch,
  };
  return deps;
}
async function member(deps: Deps, install = 'install-aaaaaaaa') {
  const invite = await createInvite(deps.kv, { name: 'Juan' }, deps.now?.());
  const r = await redeem(deps.kv, invite.code, install, deps.now?.());
  if (!r.ok) throw new Error('no canjeó');
  return { invite, token: r.token };
}
const post = (path: string, token: string, body: unknown, headers: Record<string, string> = {}) =>
  new Request(`https://proxy.test${path}`, {
    method: 'POST',
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json', ...headers },
    body: JSON.stringify(body),
  });
const get = (path: string, token: string, headers: Record<string, string> = {}) =>
  new Request(`https://proxy.test${path}`, {
    headers: { authorization: `Bearer ${token}`, ...headers },
  });

describe('controles en caliente (kill switch y versión mínima)', () => {
  it('el kill switch del panel apaga el proxy sin redeploy y se puede volver a prender', async () => {
    const d = setup();
    const { token } = await member(d);
    expect((await handleMe(get('/api/auth/me', token), d)).status).toBe(200);
    await writeControl(d.kv, { disabled: true }, 1_000_000_000);
    d.now = () => 1_000_000_100_000; // pasa el memo de 5 s
    expect((await handleMe(get('/api/auth/me', token), d)).status).toBe(503);
    await writeControl(d.kv, { disabled: false }, 1_000_000_200_000);
    d.now = () => 1_000_000_300_000;
    expect((await handleMe(get('/api/auth/me', token), d)).status).toBe(200);
  });

  it('la versión mínima editable pisa a la variable de entorno; null la saca', async () => {
    const d = setup({ MIN_APP_VERSION: '0.1.0' });
    expect(applyControl(d.cfg, {}).minAppVersion).toBe('0.1.0');
    expect(applyControl(d.cfg, { minVersion: '0.9.0' }).minAppVersion).toBe('0.9.0');
    expect(applyControl(d.cfg, { minVersion: null }).minAppVersion).toBeUndefined();
    const { token } = await member(d);
    await writeControl(d.kv, { minVersion: '0.9.0' }, 5);
    d.now = () => 1_000_000_000_000;
    const old = await handleMe(get('/api/auth/me', token, { 'x-nahizu-version': '0.8.0' }), d);
    expect(old.status).toBe(426);
    const ok = await handleMe(get('/api/auth/me', token, { 'x-nahizu-version': '0.9.1' }), d);
    expect(ok.status).toBe(200);
    expect((await readControl(d.kv, d.now!())).minVersion).toBe('0.9.0');
  });
});

describe('instalaciones por versión', () => {
  it('cada instalación queda en su última versión', async () => {
    const d = setup();
    const { token } = await member(d, 'install-bbbbbbbb');
    await handleMe(get('/api/auth/me', token, { 'x-nahizu-version': '0.8.0' }), d);
    expect(await d.kv.smembers('ver:0.8.0')).toEqual(['install-bbbbbbbb']);
    await handleMe(get('/api/auth/me', token, { 'x-nahizu-version': '0.8.1' }), d);
    expect(await d.kv.smembers('ver:0.8.0')).toEqual([]);
    expect(await d.kv.smembers('ver:0.8.1')).toEqual(['install-bbbbbbbb']);
    expect((await d.kv.smembers('vers')).sort()).toEqual(['0.8.0', '0.8.1']);
  });
});

describe('métricas anónimas', () => {
  it('cuenta por día y usuarios activos sin guardar ningún dato personal', async () => {
    const d = setup();
    const a = await member(d, 'install-aaaaaaaa');
    const b = await member(d, 'install-cccccccc');
    const body = {
      events: [
        { type: 'game', key: 'analyzed', n: 1 },
        { type: 'mode', key: 'aram', n: 2 },
        { type: 'champion', key: '777' },
        { type: 'feature', key: 'import_runes', n: 3 },
      ],
    };
    expect((await handleMetrics(post('/api/metrics', a.token, body), d)).status).toBe(200);
    expect((await handleMetrics(post('/api/metrics', b.token, body), d)).status).toBe(200);
    const day = dayLabel(Math.floor((d.now!() - 3 * 3_600_000) / 86_400_000));
    const m = await readMetrics(d.kv, day);
    expect(m.active).toBe(2);
    expect(m.counters['mode:aram']).toBe(4);
    expect(m.counters['champion:777']).toBe(2);
    expect(await weeklyActive(d.kv, [day])).toBe(2);
    // Nada de ids ni de códigos en lo guardado.
    const dump = JSON.stringify([...(await d.kv.smembers(`m:${day}:active`))]);
    expect(dump).not.toContain('install');
    expect(dump).not.toContain('NAHIZU');
  });

  it('rechaza tipos desconocidos, claves raras y campos de más', () => {
    expect(MetricsBody.safeParse({ events: [{ type: 'riotId', key: 'x' }] }).success).toBe(false);
    expect(MetricsBody.safeParse({ events: [{ type: 'feature', key: 'a b' }] }).success).toBe(
      false,
    );
    expect(MetricsBody.safeParse({ events: [], extra: 1 }).success).toBe(false);
  });
});

describe('feedback → tickets', () => {
  it('guarda el reporte con su captura aparte, limita a 5 por día y se gestiona con estados', async () => {
    const d = setup();
    const { token } = await member(d);
    const shot = 'data:image/jpeg;base64,/9j/4AAQSkZJRg==';
    const ok = await handleFeedback(
      post('/api/feedback', token, {
        text: 'Se ve mal el HUD',
        screenshot: shot,
        appVersion: '0.8.1',
      }),
      d,
    );
    expect(ok.status).toBe(200);
    const [t] = await listTickets(d.kv);
    expect(t).toMatchObject({ status: 'abierto', from: 'Juan', hasScreenshot: true });
    expect(await getScreenshot(d.kv, t!.id)).toBe(shot);
    expect(JSON.stringify(t)).not.toContain('base64'); // la captura no viaja dentro del ticket
    const up = await updateTicket(d.kv, t!.id, { status: 'resuelto', note: 'Arreglado en 0.8.2' });
    expect(up).toMatchObject({ status: 'resuelto', note: 'Arreglado en 0.8.2' });
    for (let i = 0; i < 4; i++)
      await handleFeedback(post('/api/feedback', token, { text: `otro ${i} problema` }), d);
    const sexto = await handleFeedback(post('/api/feedback', token, { text: 'uno más acá' }), d);
    expect(sexto.status).toBe(429);
  });

  it('valida el texto y el formato de la captura', () => {
    expect(FeedbackBody.safeParse({ text: 'ok' }).success).toBe(false);
    expect(
      FeedbackBody.safeParse({ text: 'algo pasó', screenshot: 'http://x/y.png' }).success,
    ).toBe(false);
    expect(FeedbackBody.safeParse({ text: 'algo pasó', extra: 1 }).success).toBe(false);
  });

  it('sin sesión no se puede mandar', async () => {
    const d = setup();
    const res = await handleFeedback(
      post('/api/feedback', 'nzs_invalidinvalidinvalid', { text: 'hola mundo' }),
      d,
    );
    expect(res.status).toBe(401);
  });
});

describe('auditoría, errores y topes alcanzados', () => {
  it('guarda quién, qué y cuándo, del más nuevo al más viejo', async () => {
    const d = setup();
    await audit(d.kv, { at: 1000, who: 'ionetodeleon', action: 'revocar código', detail: 'Juan' });
    await audit(d.kv, { at: 2000, who: 'ionetodeleon', action: 'kill switch', detail: 'apagado' });
    const rows = await readAudit(d.kv);
    expect(rows.map((r) => r.action)).toEqual(['kill switch', 'revocar código']);
  });

  it('los errores recientes se guardan con alcance y mensaje corto', async () => {
    const d = setup();
    await recordError(d.kv, 'riot', 'Riot contestó 500', 5000);
    await recordError(d.kv, 'llm', 'x'.repeat(1000), 6000);
    const e = await recentErrors(d.kv);
    expect(e[0]).toMatchObject({ scope: 'llm' });
    expect(e[0]!.message.length).toBeLessThanOrEqual(300);
  });

  it('cuenta los pedidos frenados por tope en el día', async () => {
    const d = setup({ DEFAULT_RIOT_PER_MIN: '1', RIOT_LIMITS: '1000/1' });
    const { token } = await member(d);
    const path = '/api/riot/la2/lol/league/v4/entries/by-puuid/' + 'p'.repeat(78);
    await handleRiot(get(path, token), d);
    const second = await handleRiot(get(path, token), d);
    expect(second.status).toBe(429);
    const day = Math.floor((d.now!() - 3 * 3_600_000) / 86_400_000);
    expect(Number((await d.kv.get(`qd:${day}:riot_minute`)) ?? 0)).toBe(1);
  });
});

it('createTicket usa ids distintos', async () => {
  const d = setup();
  const a = await createTicket(d.kv, FeedbackBody.parse({ text: 'primero ok' }), 'Juan', 10);
  const b = await createTicket(d.kv, FeedbackBody.parse({ text: 'segundo ok' }), 'Juan', 10);
  expect(a.id).not.toBe(b.id);
});
