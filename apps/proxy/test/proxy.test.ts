import { describe, expect, it } from 'vitest';
import { loadConfig } from '../src/config.js';
import {
  handleChat,
  handleMe,
  handleRedeem,
  handleRiot,
  handleTranscribe,
  type Deps,
} from '../src/handlers.js';
import {
  CODE_ALPHABET,
  createInvite,
  findInvite,
  generateCode,
  normalizeCode,
  revokeInvite,
} from '../src/invites.js';
import { memoryKV } from '../src/kv.js';
import { usageOf } from '../src/quota.js';
import { riotWindowOk } from '../src/riot-limit.js';
import { resolveRiot } from '../src/riot-routes.js';
import { redeem, verifyToken } from '../src/sessions.js';

const PUUID = 'p'.repeat(78);
const MATCH = 'LA2_1234567890';

function setup(
  env: Record<string, string> = {},
  upstream?: (url: string, init?: RequestInit) => Response | Promise<Response>,
) {
  let t = Date.UTC(2026, 11, 2, 15, 0, 0);
  const calls: string[] = [];
  const deps: Deps = {
    kv: memoryKV(() => t),
    cfg: loadConfig({ RIOT_API_KEY: 'RGAPI-test', LLM_API_KEY: 'gsk-test', ...env }),
    now: () => t,
    fetch: (async (url: string | URL | Request, init?: RequestInit) => {
      calls.push(String(url));
      return upstream ? upstream(String(url), init) : new Response('{}', { status: 200 });
    }) as typeof fetch,
  };
  return { deps, calls, advance: (ms: number) => (t += ms) };
}
const req = (path: string, token: string | null, init: RequestInit = {}) =>
  new Request(`https://proxy.test${path}`, {
    ...init,
    headers: {
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...(init.headers as Record<string, string> | undefined),
    },
  });
async function member(deps: Deps, opts: Parameters<typeof createInvite>[1] = { name: 'Juan' }) {
  const invite = await createInvite(deps.kv, opts, deps.now?.());
  const r = await redeem(deps.kv, invite.code, 'install-aaaaaaaa', deps.now?.());
  if (!r.ok) throw new Error('no canjeó');
  return { invite, token: r.token };
}
const json = (o: unknown) => JSON.stringify(o);

describe('códigos de invitación', () => {
  it('formato NAHIZU-XXXX-XXXX sin caracteres confusos (0/O/1/I)', () => {
    for (let i = 0; i < 200; i++) {
      const c = generateCode();
      expect(c).toMatch(/^NAHIZU-[A-Z2-9]{4}-[A-Z2-9]{4}$/);
      expect(/[01OIL]/.test(c.slice(7))).toBe(false);
    }
    expect(CODE_ALPHABET).not.toMatch(/[01OIL]/);
  });
  it('acepta el código con minúsculas, espacios o sin guiones', () => {
    expect(normalizeCode('nahizu k7m2 9xq4')).toBe('NAHIZU-K7M2-9XQ4');
    expect(normalizeCode('K7M29XQ4')).toBe('NAHIZU-K7M2-9XQ4');
    expect(normalizeCode('NAHIZU-K7M2-9XO4')).toBeNull(); // la O no existe en el alfabeto
    expect(normalizeCode('corto')).toBeNull();
  });
});

describe('canje y sesiones', () => {
  it('por defecto un código sirve para UNA instalación; la misma instalación puede volver a canjear', async () => {
    const { deps } = setup();
    const inv = await createInvite(deps.kv, { name: 'Juan' });
    const a = await redeem(deps.kv, inv.code, 'install-aaaaaaaa');
    expect(a).toMatchObject({ ok: true, name: 'Juan' });
    expect(await redeem(deps.kv, inv.code, 'install-aaaaaaaa')).toMatchObject({ ok: true });
    expect(await redeem(deps.kv, inv.code, 'install-bbbbbbbb')).toEqual({ ok: false });
  });
  it('usos máximos configurables', async () => {
    const { deps } = setup();
    const inv = await createInvite(deps.kv, { name: 'Pareja', maxUses: 2 });
    expect((await redeem(deps.kv, inv.code, 'install-aaaaaaaa')).ok).toBe(true);
    expect((await redeem(deps.kv, inv.code, 'install-bbbbbbbb')).ok).toBe(true);
    expect((await redeem(deps.kv, inv.code, 'install-cccccccc')).ok).toBe(false);
  });
  it('un código vencido o inexistente no canjea', async () => {
    const { deps, advance } = setup();
    const inv = await createInvite(
      deps.kv,
      { name: 'Temporal', expiresAt: Date.UTC(2026, 11, 3) },
      deps.now?.(),
    );
    expect((await redeem(deps.kv, inv.code, 'install-aaaaaaaa', deps.now?.())).ok).toBe(true);
    advance(3 * 86_400_000);
    expect((await redeem(deps.kv, inv.code, 'install-bbbbbbbb', deps.now?.())).ok).toBe(false);
    expect((await redeem(deps.kv, 'NAHIZU-AAAA-BBBB', 'install-aaaaaaaa')).ok).toBe(false);
  });
  it('revocar un código invalida también sus sesiones ya emitidas', async () => {
    const { deps } = setup();
    const { invite, token } = await member(deps);
    expect(await verifyToken(deps.kv, token)).not.toBeNull();
    expect(await revokeInvite(deps.kv, invite.code)).toBe(true);
    expect(await verifyToken(deps.kv, token)).toBeNull();
    expect((await handleMe(req('/api/auth/me', token), deps)).status).toBe(401);
  });
  it('encuentra el código por nombre', async () => {
    const { deps } = setup();
    const { invite } = await member(deps, { name: 'Juan' });
    expect((await findInvite(deps.kv, 'juan'))?.code).toBe(invite.code);
  });
  it('POST /redeem: "Código inválido o ya usado" y tope de intentos fallidos por IP', async () => {
    const { deps } = setup();
    const post = (code: string) =>
      handleRedeem(
        new Request('https://p.test/api/auth/redeem', {
          method: 'POST',
          body: json({ code, installId: 'install-aaaaaaaa' }),
          headers: { 'x-forwarded-for': '1.2.3.4' },
        }),
        deps,
      );
    for (let i = 0; i < 10; i++) {
      const r = await post('NAHIZU-AAAA-BBBB');
      expect(r.status).toBe(401);
      expect((await r.json()).message).toBe('Código inválido o ya usado');
    }
    expect((await post('NAHIZU-AAAA-BBBB')).status).toBe(429);
  });
});

describe('kill switch y auth', () => {
  it('sin token o con PROXY_DISABLED=1 no pasa nada (y no se llama a Riot)', async () => {
    const { deps, calls } = setup();
    expect(
      (await handleRiot(req(`/api/riot/la2/lol/league/v4/entries/by-puuid/${PUUID}`, null), deps))
        .status,
    ).toBe(401);
    const off = setup({ PROXY_DISABLED: '1' });
    const { token } = await member(off.deps);
    expect(
      (
        await handleRiot(
          req(`/api/riot/la2/lol/league/v4/entries/by-puuid/${PUUID}`, token),
          off.deps,
        )
      ).status,
    ).toBe(503);
    expect(calls.length + off.calls.length).toBe(0);
  });
});

describe('Riot: lista cerrada, validación y caché', () => {
  it('solo las rutas que usa la app; todo lo demás es 404 y los parámetros raros, 400', () => {
    const q = new URLSearchParams();
    expect(resolveRiot('la2', '/lol/league/v4/entries/by-puuid/' + PUUID, q)).toMatchObject({
      route: { name: 'league/by-puuid' },
    });
    expect(resolveRiot('americas', '/lol/match/v5/matches/' + MATCH, q)).toMatchObject({
      route: { name: 'match' },
    });
    expect(resolveRiot('americas', `/lol/match/v5/matches/${MATCH}/timeline`, q)).toMatchObject({
      route: { name: 'match/timeline' },
    });
    expect(resolveRiot('la2', '/lol/summoner/v4/summoners/me', q)).toBeNull();
    expect(resolveRiot('la2', '/lol/summoner/v4/summoners/by-puuid/' + PUUID, q)).toMatchObject({
      route: { name: 'summoner/by-puuid' },
    });
    expect(resolveRiot('la2', '/lol/league/v4/entries/by-puuid/corto', q)).toHaveProperty('error');
    expect(resolveRiot('americas', '/lol/league/v4/entries/by-puuid/' + PUUID, q)).toHaveProperty(
      'error',
    ); // host de región donde va una plataforma
    expect(resolveRiot('la2', '/lol/match/v5/matches/' + MATCH, q)).toHaveProperty('error');
    expect(
      resolveRiot(
        'americas',
        `/lol/match/v5/matches/by-puuid/${PUUID}/ids`,
        new URLSearchParams('count=500'),
      ),
    ).toHaveProperty('error');
    expect(
      resolveRiot(
        'americas',
        `/lol/match/v5/matches/by-puuid/${PUUID}/ids`,
        new URLSearchParams('hack=1'),
      ),
    ).toHaveProperty('error');
  });
  it('pide a Riot con la key del proxy (nunca la del usuario), valida la salida y cachea las partidas 30 días', async () => {
    const match = { metadata: {}, info: { participants: [{ puuid: 'x' }] } };
    const { deps, calls, advance } = setup({}, () => new Response(json(match), { status: 200 }));
    const { token } = await member(deps);
    const get = () =>
      handleRiot(req(`/api/riot/americas/lol/match/v5/matches/${MATCH}`, token), deps);
    const a = await get();
    expect(a.status).toBe(200);
    expect(a.headers.get('x-cache')).toBe('MISS');
    advance(86_400_000 * 20);
    const b = await get();
    expect(b.headers.get('x-cache')).toBe('HIT');
    expect(calls).toHaveLength(1);
    expect(calls[0]).toBe(`https://americas.api.riotgames.com/lol/match/v5/matches/${MATCH}`);
    advance(86_400_000 * 11);
    expect((await get()).headers.get('x-cache')).toBe('MISS'); // a los 30 días vence
  });
  it('una respuesta de Riot con otra forma no se reenvía ni se cachea (502)', async () => {
    const { deps } = setup({}, () => new Response(json({ cualquier: 'cosa' }), { status: 200 }));
    const { token } = await member(deps);
    const r = await handleRiot(
      req(`/api/riot/americas/lol/match/v5/matches/${MATCH}`, token),
      deps,
    );
    expect(r.status).toBe(502);
    expect(await deps.kv.get(`rc:americas/lol/match/v5/matches/${MATCH}?`)).toBeNull();
  });
  it('si la key de Riot no sirve, no se filtra: 502 genérico', async () => {
    const { deps } = setup({}, () => new Response('{}', { status: 403 }));
    const { token } = await member(deps);
    const r = await handleRiot(
      req(`/api/riot/la2/lol/league/v4/entries/by-puuid/${PUUID}`, token),
      deps,
    );
    expect(r.status).toBe(502);
    expect(JSON.stringify(await r.json())).not.toContain('RGAPI');
  });
  it('cuota por minuto por código y límite de Riot por región', async () => {
    const { deps, calls } = setup(
      { DEFAULT_RIOT_PER_MIN: '3' },
      () => new Response(json([]), { status: 200 }),
    );
    const { token } = await member(deps);
    let last = 0;
    for (let i = 0; i < 5; i++) {
      const r = await handleRiot(
        req(`/api/riot/la2/lol/league/v4/entries/by-puuid/${'a'.repeat(30 + i)}`, token),
        deps,
      );
      last = r.status;
    }
    expect(last).toBe(429);
    expect(calls).toHaveLength(3);
    // ventana de Riot: 18/1 s
    const kv = memoryKV(() => 0);
    const lim = [
      [18, 1],
      [90, 120],
    ] as const;
    let ok = 0;
    for (let i = 0; i < 25; i++) if ((await riotWindowOk(kv, 'americas', lim, 500)).ok) ok++;
    expect(ok).toBe(18);
    expect((await riotWindowOk(kv, 'asia', lim, 500)).ok).toBe(true); // otra región, otra cuenta
  });
  it('consumo por código: de hoy y total', async () => {
    const { deps } = setup({}, () => new Response(json([]), { status: 200 }));
    const { invite, token } = await member(deps);
    for (let i = 0; i < 3; i++)
      await handleRiot(
        req(`/api/riot/la2/lol/league/v4/entries/by-puuid/${'b'.repeat(30 + i)}`, token),
        deps,
      );
    expect(await usageOf(deps.kv, invite.code, deps.cfg, deps.now?.())).toMatchObject({
      riotToday: 3,
      riotTotal: 3,
      installs: 1,
    });
  });
});

describe('IA', () => {
  const chat = (token: string, body: unknown) =>
    handleChat(
      req('/api/llm/v1/chat/completions', token, {
        method: 'POST',
        body: json(body),
        headers: { 'content-type': 'application/json' },
      }),
      setupDeps,
    );
  let setupDeps: Deps;
  const ok = { choices: [{ message: { role: 'assistant', content: '{}' } }], usage: {} };
  const base = { model: 'openai/gpt-oss-120b', messages: [{ role: 'user', content: 'hola' }] };

  it('reenvía a la IA con la key del proxy y valida entrada y salida', async () => {
    const s = setup({}, (_u, init) => {
      expect((init?.headers as Record<string, string>).authorization).toBe('Bearer gsk-test');
      return new Response(json(ok), { status: 200 });
    });
    setupDeps = s.deps;
    const { token } = await member(s.deps);
    expect((await chat(token, base)).status).toBe(200);
    expect((await chat(token, { ...base, model: 'otro/modelo' })).status).toBe(400);
    expect((await chat(token, { ...base, max_tokens: 99999 })).status).toBe(400);
    expect((await chat(token, { ...base, stream: true })).status).toBe(400);
    expect((await chat(token, { ...base, tools: [] })).status).toBe(400);
    expect(s.calls).toHaveLength(1);
  });
  it('al llegar al tope diario: 429 con código quota_llm_day y el mensaje de la app', async () => {
    const s = setup({ DEFAULT_LLM_PER_DAY: '2' }, () => new Response(json(ok), { status: 200 }));
    setupDeps = s.deps;
    const { token } = await member(s.deps);
    await chat(token, base);
    await chat(token, base);
    const r = await chat(token, base);
    expect(r.status).toBe(429);
    const body = await r.json();
    expect(body.error.code).toBe('quota_llm_day');
    expect(body.error.message).toBe(
      'Llegaste al límite de IA de hoy, seguís con recomendaciones del motor.',
    );
    expect(Number(r.headers.get('retry-after'))).toBeGreaterThan(0);
    // al día siguiente (hora de Argentina) se renueva
    s.advance(13 * 3_600_000);
    expect((await chat(token, base)).status).toBe(200);
  });
  it('tope global: aunque cada código tenga cuota, la suma no pasa del límite', async () => {
    const s = setup({ GLOBAL_LLM_PER_DAY: '2' }, () => new Response(json(ok), { status: 200 }));
    setupDeps = s.deps;
    const a = await member(s.deps, { name: 'A' });
    const inv = await createInvite(s.deps.kv, { name: 'B' });
    const b = await redeem(s.deps.kv, inv.code, 'install-bbbbbbbb');
    if (!b.ok) throw new Error('x');
    await chat(a.token, base);
    await chat(b.token, base);
    expect((await chat(a.token, base)).status).toBe(429);
  });
  it('transcripción: tope de tamaño y modelo permitido', async () => {
    const s = setup({}, () => new Response(json({ text: 'hola' }), { status: 200 }));
    const { token } = await member(s.deps);
    const form = (bytes: number, model = 'whisper-large-v3-turbo') => {
      const f = new FormData();
      f.set('file', new Blob([new Uint8Array(bytes)]), 'a.webm');
      f.set('model', model);
      return handleTranscribe(
        req('/api/llm/v1/audio/transcriptions', token, { method: 'POST', body: f }),
        s.deps,
      );
    };
    expect((await form(1000)).status).toBe(200);
    expect((await form(5 * 1024 * 1024)).status).toBe(413);
    expect((await form(1000, 'otro')).status).toBe(400);
  });
});

describe('administración (proxy:invite)', () => {
  it('listar muestra nombre, estado, fecha de uso y consumo del día y total', async () => {
    const { listRows, formatRows, parseExpiry } = await import('../src/admin.js');
    const s = setup({}, () => new Response(json([]), { status: 200 }));
    expect(formatRows([])).toContain('No hay códigos');
    const nuevo = await createInvite(s.deps.kv, { name: 'Sin usar' });
    const { invite, token } = await member(s.deps, { name: 'Juan' });
    for (let i = 0; i < 2; i++)
      await handleRiot(
        req(`/api/riot/la2/lol/league/v4/entries/by-puuid/${'c'.repeat(30 + i)}`, token),
        s.deps,
      );
    const rows = await listRows(s.deps.kv, s.deps.cfg, s.deps.now?.());
    expect(rows.find((r) => r.code === nuevo.code)?.status).toBe('sin usar');
    expect(rows.find((r) => r.code === invite.code)).toMatchObject({
      status: 'activo',
      riotToday: 2,
      riotTotal: 2,
      installs: '1/1',
    });
    const text = formatRows(rows);
    expect(text).toContain('Juan');
    expect(text).toContain(invite.code);
    await revokeInvite(s.deps.kv, invite.code);
    expect(
      (await listRows(s.deps.kv, s.deps.cfg)).find((r) => r.code === invite.code)?.status,
    ).toBe('revocado');
    expect(parseExpiry('30d', 0)).toBe(30 * 86_400_000);
    expect(parseExpiry('2026-12-31')).toBe(Date.UTC(2026, 11, 31, 23, 59, 59));
    expect(parseExpiry('mañana')).toBeNull();
  });
});

describe('GET /api/health', () => {
  it('sin variables: dice qué falta (sin mostrar valores) y no lanza', async () => {
    const { healthCheck } = await import('../src/health.js');
    const h = await healthCheck({});
    expect(h).toMatchObject({
      ok: false,
      redis: 'missing',
      configured: { riotKey: false, llmKey: false, upstash: false },
    });
    expect(h.problems.join(' ')).toContain('RIOT_API_KEY');
    expect(h.problems.join(' ')).toContain('UPSTASH_REDIS_REST_URL');
  });
  it('con todo cargado y Redis andando: ok, y las keys nunca aparecen en la respuesta', async () => {
    const { healthCheck } = await import('../src/health.js');
    const kv = memoryKV();
    const h = await healthCheck(
      {
        RIOT_API_KEY: 'RGAPI-secreta',
        LLM_API_KEY: 'gsk-secreta',
        UPSTASH_REDIS_REST_URL: 'https://x',
        UPSTASH_REDIS_REST_TOKEN: 't',
      },
      () => kv,
    );
    expect(h).toMatchObject({ ok: true, redis: 'ok', problems: [] });
    expect(JSON.stringify(h)).not.toMatch(/secreta/);
  });
  it('Redis caído: error, no se cae', async () => {
    const { healthCheck } = await import('../src/health.js');
    const broken = { ...memoryKV(), set: async () => Promise.reject(new Error('boom')) };
    const h = await healthCheck(
      {
        RIOT_API_KEY: 'a',
        LLM_API_KEY: 'b',
        UPSTASH_REDIS_REST_URL: 'https://x',
        UPSTASH_REDIS_REST_TOKEN: 't',
      },
      () => broken,
    );
    expect(h).toMatchObject({ ok: false, redis: 'error' });
  });
  it('el kill switch se ve en el health', async () => {
    const { healthCheck } = await import('../src/health.js');
    const h = await healthCheck(
      { PROXY_DISABLED: '1', UPSTASH_REDIS_REST_URL: 'https://x', UPSTASH_REDIS_REST_TOKEN: 't' },
      () => memoryKV(),
    );
    expect(h).toMatchObject({ ok: false, disabled: true });
  });
});

describe('versión mínima de la app (426)', () => {
  const PUUID2 = 'q'.repeat(78);
  const riot = (deps: Deps, token: string, version?: string) =>
    handleRiot(
      req(`/api/riot/la2/lol/league/v4/entries/by-puuid/${PUUID2}`, token, {
        headers: version ? { 'x-nahizu-version': version } : {},
      }),
      deps,
    );
  it('por debajo del mínimo contesta 426 con el mensaje y la versión mínima; igual o mayor pasa', async () => {
    const s = setup({ MIN_APP_VERSION: '0.3.1' }, () => new Response(json([]), { status: 200 }));
    const { token } = await member(s.deps);
    const old = await riot(s.deps, token, '0.3.0');
    expect(old.status).toBe(426);
    expect(await old.json()).toMatchObject({
      error: 'upgrade_required',
      message: 'Actualizá para seguir usando Nahizu Sensei',
      minVersion: '0.3.1',
    });
    expect((await riot(s.deps, token, '0.3.1')).status).toBe(200);
    expect((await riot(s.deps, token, '0.10.0')).status).toBe(200);
    expect(s.calls).toHaveLength(1); // lo rechazado no llegó a Riot (y el segundo aprobado salió de la caché)
  });
  it('las apps que no mandan versión (hasta la 0.3.0) cuentan como 0.3.0', async () => {
    const s = setup({ MIN_APP_VERSION: '0.3.1' }, () => new Response(json([]), { status: 200 }));
    const { token } = await member(s.deps);
    expect((await riot(s.deps, token)).status).toBe(426);
    const ok = setup({ MIN_APP_VERSION: '0.3.0' }, () => new Response(json([]), { status: 200 }));
    const m = await member(ok.deps);
    expect((await riot(ok.deps, m.token)).status).toBe(200);
  });
  it('sin MIN_APP_VERSION nadie se bloquea; también rige para la IA y el canje del código', async () => {
    const free = setup({}, () => new Response(json([]), { status: 200 }));
    const f = await member(free.deps);
    expect((await riot(free.deps, f.token, '0.0.1')).status).toBe(200);
    const s = setup({ MIN_APP_VERSION: '1.0.0' });
    const { token } = await member(s.deps);
    const chat = await handleChat(
      req('/api/llm/v1/chat/completions', token, {
        method: 'POST',
        body: JSON.stringify({
          model: 'openai/gpt-oss-120b',
          messages: [{ role: 'user', content: 'hola' }],
        }),
        headers: { 'x-nahizu-version': '0.9.0' },
      }),
      s.deps,
    );
    expect(chat.status).toBe(426);
    const redeemRes = await handleRedeem(
      new Request('https://p.test/api/auth/redeem', {
        method: 'POST',
        body: JSON.stringify({ code: 'NAHIZU-AAAA-BBBB', installId: 'install-aaaaaaaa' }),
        headers: { 'x-nahizu-version': '0.9.0' },
      }),
      s.deps,
    );
    expect(redeemRes.status).toBe(426);
  });
  it('/api/health publica la versión mínima (la app la consulta sin sesión)', async () => {
    const { healthCheck } = await import('../src/health.js');
    const h = await healthCheck(
      {
        MIN_APP_VERSION: '0.3.1',
        UPSTASH_REDIS_REST_URL: 'https://x',
        UPSTASH_REDIS_REST_TOKEN: 't',
      },
      () => memoryKV(),
    );
    expect(h.minVersion).toBe('0.3.1');
    expect((await healthCheck({})).minVersion).toBeNull();
  });
});

describe('proxy: cuenta por Riot ID', () => {
  const enc = (n: string, t: string) =>
    `/riot/account/v1/accounts/by-riot-id/${encodeURIComponent(n)}/${encodeURIComponent(t)}`;
  it('acepta nombres con espacio y tags con tilde o ñ', () => {
    for (const [n, t] of [
      ['Hide on bush', 'KR1'],
      ['Ñandú Veloz', 'ÑAN'],
      ['José Luis', 'LAS'],
    ] as const) {
      const r = resolveRiot('americas', enc(n, t), new URLSearchParams());
      expect(r && 'route' in r ? r.route.name : r).toBe('account/by-riot-id');
    }
  });
  it('sigue rechazando lo raro', () => {
    expect(resolveRiot('americas', enc('a', 'x y'), new URLSearchParams())).toEqual({
      error: expect.stringContaining('inválidos'),
    });
    expect(resolveRiot('la2', enc('a', 'LAS'), new URLSearchParams())).toEqual({
      error: expect.stringContaining('no sirve'),
    });
  });
  it('llega a Riot con el nombre codificado (espacio = %20)', async () => {
    const { deps, calls } = setup(
      {},
      () => new Response(JSON.stringify({ puuid: 'p' }), { status: 200 }),
    );
    const { token } = await member(deps);
    const res = await handleRiot(
      req(`/api/riot/americas${enc('Hide on bush', 'KR1')}`, token),
      deps,
    );
    expect(res.status).toBe(200);
    expect(calls.at(-1)).toBe(
      'https://americas.api.riotgames.com/riot/account/v1/accounts/by-riot-id/Hide%20on%20bush/KR1',
    );
  });
});
