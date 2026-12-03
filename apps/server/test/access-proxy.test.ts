import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import OpenAI from 'openai';
import { afterEach, describe, expect, it } from 'vitest';
import {
  handleChat,
  handleMe,
  handleRiot,
  handleRedeem,
  type Deps,
} from '../../proxy/src/handlers';
import { healthCheck } from '../../proxy/src/health';
import { loadConfig } from '../../proxy/src/config';
import { loadConfig as loadAppConfig } from '../src/config';
import { createInvite, revokeInvite } from '../../proxy/src/invites';
import { memoryKV } from '../../proxy/src/kv';
import { AccessStore, accessMode, proxyLlmFetch, proxyRiotFetch } from '../src/access/store';
import { LlmClient, LlmQuotaError } from '../src/llm/client';
import { RiotApi } from '../src/riot/endpoints';
import { RiotClient } from '../src/riot/client';
import { ProxyMonitor } from '../src/access/monitor';
import { StateStore } from '../src/state';

/** El proxy REAL (sus handlers) servido por HTTP, con Redis en memoria y Riot/IA falsos: prueba la app y el proxy juntos. */
async function startProxy(env: Record<string, string> = {}) {
  const kv = memoryKV();
  const upstream: string[] = [];
  const deps: Deps = {
    kv,
    cfg: loadConfig({ RIOT_API_KEY: 'RGAPI-x', LLM_API_KEY: 'gsk-x', ...env }),
    fetch: (async (url: string | URL | Request) => {
      upstream.push(String(url));
      const u = String(url);
      if (u.includes('/chat/completions'))
        return new Response(
          JSON.stringify({
            choices: [{ message: { role: 'assistant', content: '{"ok":true}' } }],
            usage: { prompt_tokens: 3, completion_tokens: 2 },
          }),
          { status: 200 },
        );
      return new Response(JSON.stringify({ id: 'LA2', name: 'LAS' }), { status: 200 });
    }) as typeof fetch,
  };
  const server = http.createServer(async (req, res) => {
    const chunks: Buffer[] = [];
    for await (const c of req) chunks.push(c as Buffer);
    const body = Buffer.concat(chunks);
    const request = new Request(`http://127.0.0.1${req.url}`, {
      method: req.method,
      headers: req.headers as Record<string, string>,
      ...(req.method === 'GET' || req.method === 'HEAD' ? {} : { body }),
    });
    const p = new URL(request.url).pathname;
    if (p === '/api/health') {
      const h = await healthCheck(
        {
          RIOT_API_KEY: 'RGAPI-x',
          LLM_API_KEY: 'gsk-x',
          ...env,
          UPSTASH_REDIS_REST_URL: 'x',
          UPSTASH_REDIS_REST_TOKEN: 'y',
        },
        () => kv,
      );
      res.writeHead(200, { 'content-type': 'application/json' });
      return void res.end(JSON.stringify(h));
    }
    const handler =
      p === '/api/auth/redeem'
        ? handleRedeem
        : p === '/api/auth/me'
          ? handleMe
          : p.startsWith('/api/riot/')
            ? handleRiot
            : p === '/api/llm/v1/chat/completions'
              ? handleChat
              : null;
    const out = handler ? await handler(request, deps) : new Response('{}', { status: 404 });
    res.writeHead(out.status, Object.fromEntries(out.headers.entries()));
    res.end(Buffer.from(await out.arrayBuffer()));
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  return {
    url,
    kv,
    upstream,
    close: () => new Promise<void>((r) => (server.closeAllConnections(), server.close(() => r()))),
  };
}

let closers: Array<() => Promise<void> | void> = [];
afterEach(async () => {
  for (const c of closers) await c();
  closers = [];
});
const tmp = () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'access-'));
  closers.push(() => fs.rmSync(dir, { recursive: true, force: true }));
  return path.join(dir, 'access.json');
};

describe('modo de acceso', () => {
  it('proxy por defecto en la app instalada (supervisada), local en desarrollo; el simulador siempre local', () => {
    expect(accessMode({ NAHIZU_SUPERVISED: '1' }, false)).toBe('proxy');
    expect(accessMode({}, false)).toBe('local');
    // La app instalada es SIEMPRE proxy (ACCESS_MODE no la cambia); el modo local es solo para desarrollo.
    expect(accessMode({ NAHIZU_SUPERVISED: '1', ACCESS_MODE: 'local' }, false)).toBe('proxy');
    expect(accessMode({ ACCESS_MODE: 'proxy' }, false)).toBe('proxy');
    expect(accessMode({ NAHIZU_SUPERVISED: '1' }, true)).toBe('local');
  });
});

describe('app + proxy de punta a punta', () => {
  it('el código se canjea UNA vez y la sesión queda guardada (sobrevive a reiniciar y actualizar)', async () => {
    const proxy = await startProxy();
    closers.push(proxy.close);
    const inv = await createInvite(proxy.kv, { name: 'Juan' });
    const file = tmp();
    const a = new AccessStore(file, 'proxy', proxy.url);
    expect(a.status()).toMatchObject({ mode: 'proxy', signedIn: false, name: null });
    expect(await a.redeem(inv.code)).toEqual({ ok: true, name: 'Juan' });
    expect(a.status()).toMatchObject({ signedIn: true, name: 'Juan' });
    // "Reiniciar / actualizar la app": otro AccessStore sobre el mismo archivo sigue con la sesión.
    const b = new AccessStore(file, 'proxy', proxy.url);
    expect(b.status()).toMatchObject({ signedIn: true, name: 'Juan' });
    expect(b.token()).toBe(a.token());
    expect(JSON.parse(fs.readFileSync(file, 'utf8')).installId).toMatch(/^inst-/);
  });

  it('código inválido o ya usado (otra instalación)', async () => {
    const proxy = await startProxy();
    closers.push(proxy.close);
    const inv = await createInvite(proxy.kv, { name: 'Juan' });
    expect(await new AccessStore(tmp(), 'proxy', proxy.url).redeem(inv.code)).toMatchObject({
      ok: true,
    });
    const otra = await new AccessStore(tmp(), 'proxy', proxy.url).redeem(inv.code);
    expect(otra).toEqual({ ok: false, message: 'Código inválido o ya usado' });
    expect(
      await new AccessStore(tmp(), 'proxy', proxy.url).redeem('NAHIZU-ZZZZ-ZZZZ'),
    ).toMatchObject({ ok: false });
  });

  it('sin internet / proxy caído: mensaje claro, no se rompe', async () => {
    const r = await new AccessStore(tmp(), 'proxy', 'http://127.0.0.1:1').redeem(
      'NAHIZU-ABCD-EFGH',
    );
    expect(r).toMatchObject({
      ok: false,
      message: expect.stringContaining('No llego al servidor de acceso'),
    });
  });

  it('Riot por el proxy: el cliente de la app funciona con el token y nunca manda una key de Riot', async () => {
    const proxy = await startProxy();
    closers.push(proxy.close);
    const inv = await createInvite(proxy.kv, { name: 'Juan' });
    const access = new AccessStore(tmp(), 'proxy', proxy.url);
    await access.redeem(inv.code);
    const api = new RiotApi(new RiotClient({ apiKey: 'via-proxy', fetch: proxyRiotFetch(access) }));
    expect(await api.platformStatus('la2')).toMatchObject({ id: 'LA2' });
    expect(proxy.upstream[0]).toBe('https://la2.api.riotgames.com/lol/status/v4/platform-data');
  });

  it('si el dueño revoca el código, la sesión deja de valer y la app vuelve a pedir uno', async () => {
    const proxy = await startProxy();
    closers.push(proxy.close);
    const inv = await createInvite(proxy.kv, { name: 'Juan' });
    const access = new AccessStore(tmp(), 'proxy', proxy.url);
    await access.redeem(inv.code);
    await revokeInvite(proxy.kv, inv.code);
    const client = new RiotClient({
      apiKey: 'via-proxy',
      fetch: proxyRiotFetch(access),
      retry: { maxServerErrors: 0, max429: 0, baseDelayMs: 1 },
    });
    await expect(new RiotApi(client).platformStatus('la2')).rejects.toThrow();
    expect(access.status().signedIn).toBe(false);
  });

  it('IA por el proxy y aviso al llegar al tope diario (sin cortar la app)', async () => {
    const proxy = await startProxy({ DEFAULT_LLM_PER_DAY: '1' });
    closers.push(proxy.close);
    const inv = await createInvite(proxy.kv, { name: 'Juan' });
    const access = new AccessStore(tmp(), 'proxy', proxy.url);
    await access.redeem(inv.code);
    const llm = new LlmClient({
      apiKey: 'via-proxy',
      baseUrl: `${access.proxyUrl}/api/llm/v1`,
      model: 'openai/gpt-oss-120b',
      openai: new OpenAI({
        apiKey: 'via-proxy',
        baseURL: `${access.proxyUrl}/api/llm/v1`,
        fetch: proxyLlmFetch(access),
        maxRetries: 0,
      }),
    });
    const { z } = await import('zod');
    const ask = () =>
      llm.chatJson({
        system: 's',
        user: 'u',
        name: 'x',
        jsonSchema: { type: 'object' },
        schema: z.object({ ok: z.boolean() }),
      });
    expect((await ask()).data).toEqual({ ok: true });
    const err = await ask().catch((e: unknown) => e);
    expect(err).toBeInstanceOf(LlmQuotaError);
    expect((err as LlmQuotaError).message).toBe(
      'Llegaste al límite de IA de hoy, seguís con recomendaciones del motor.',
    );
    expect((err as LlmQuotaError).retryAfterSec).toBeGreaterThan(0);
  });
});

describe('versión mínima (actualización obligatoria)', () => {
  it('el proxy publica minVersion en /api/health y la app instalada más vieja queda bloqueada', async () => {
    const proxy = await startProxy({ MIN_APP_VERSION: '0.3.1' });
    closers.push(proxy.close);
    const viejo = new AccessStore(tmp(), 'proxy', proxy.url, fetch, '0.3.0');
    expect(viejo.status()).toMatchObject({ blocked: false, appVersion: '0.3.0' });
    await viejo.refreshMinVersion();
    expect(viejo.status()).toMatchObject({ blocked: true, minVersion: '0.3.1' });
    const actual = new AccessStore(tmp(), 'proxy', proxy.url, fetch, '0.3.1');
    await actual.refreshMinVersion();
    expect(actual.status().blocked).toBe(false);
  });

  it('si el proxy contesta 426, la app queda bloqueada aunque no haya consultado el health', async () => {
    const proxy = await startProxy({ MIN_APP_VERSION: '0.3.1' });
    closers.push(proxy.close);
    const inv = await createInvite(proxy.kv, { name: 'Juan' });
    // La app 0.3.1 canjea el código; después el dueño sube el mínimo a 0.4.0 y esa app recibe 426.
    const access = new AccessStore(tmp(), 'proxy', proxy.url, fetch, '0.3.1');
    expect(await access.redeem(inv.code)).toMatchObject({ ok: true });
    const client = new RiotClient({
      apiKey: 'via-proxy',
      fetch: proxyRiotFetch(access),
      retry: { maxServerErrors: 0, max429: 0, baseDelayMs: 1 },
    });
    expect(await new RiotApi(client).platformStatus('la2')).toMatchObject({ id: 'LA2' }); // 0.3.1 ≥ 0.3.1: pasa
    const proxy2 = await startProxy({ MIN_APP_VERSION: '0.4.0' });
    closers.push(proxy2.close);
    const inv2 = await createInvite(proxy2.kv, { name: 'Ana' });
    const a2 = new AccessStore(tmp(), 'proxy', proxy2.url, fetch, '0.3.1');
    const r = await a2.redeem(inv2.code);
    expect(r).toEqual({ ok: false, message: 'Actualizá para seguir usando Nahizu Sensei' });
    expect(a2.status()).toMatchObject({ blocked: true, minVersion: '0.4.0' });
  });

  it('en modo local o sin versión (desarrollo) nunca se bloquea', async () => {
    const local = new AccessStore(tmp(), 'local', 'http://127.0.0.1:1', fetch, '0.0.1');
    await local.refreshMinVersion();
    local.requireUpgrade('9.9.9');
    expect(local.status().blocked).toBe(false);
    const dev = new AccessStore(tmp(), 'proxy', 'http://127.0.0.1:1', fetch, null);
    expect(dev.status().blocked).toBe(false);
  });
});

describe('conexiones por el proxy (puntitos con motivo)', () => {
  const setup = async (
    env: Record<string, string> = {},
    redeem = true,
    url?: (p: string) => string,
  ) => {
    const proxy = await startProxy(env);
    closers.push(proxy.close);
    const access = new AccessStore(tmp(), 'proxy', url ? url(proxy.url) : proxy.url);
    if (redeem) await access.redeem((await createInvite(proxy.kv, { name: 'Juan' })).code);
    const state = new StateStore(loadAppConfig({ MOCK: '1' }));
    const api = new RiotApi(
      new RiotClient({
        apiKey: 'via-proxy',
        fetch: proxyRiotFetch(access),
        retry: { maxServerErrors: 0, max429: 0, baseDelayMs: 1 },
      }),
    );
    const monitor = new ProxyMonitor({
      access,
      state,
      riot: () => api,
      platform: () => 'la2',
      llmModel: 'openai/gpt-oss-120b',
      log: { info() {}, warn() {} },
    });
    return { proxy, access, state, monitor };
  };

  it('con sesión válida: Riot conectado e IA lista (ya no queda «Desactivado» ni «Conectando…»)', async () => {
    const { state, monitor, access } = await setup();
    const steps = await monitor.check();
    expect(steps.filter((s) => !s.ok)).toEqual([]);
    expect(state.connections).toMatchObject({ riotApi: 'connected', llm: 'configured' });
    expect(state.connectionDetails.llm?.reason).toContain('de');
    // Cada pedido queda registrado para el Diagnóstico.
    expect(access.calls.recent().map((c) => c.route)).toEqual(
      expect.arrayContaining(['/api/health', '/api/auth/me']),
    );
  });

  it('«Probar conexión» hace un pedido real a la IA y lo marca conectado', async () => {
    const { state, monitor } = await setup();
    const steps = await monitor.check({ probeLlm: true });
    expect(steps.find((s) => s.id === 'llm')).toMatchObject({ ok: true });
    expect(state.connections.llm).toBe('connected');
  });

  it('sin código: los dos puntitos en rojo con el motivo y qué hacer', async () => {
    const { state, monitor } = await setup({}, false);
    await monitor.check();
    expect(state.connections).toMatchObject({ riotApi: 'disconnected', llm: 'disconnected' });
    expect(state.connectionDetails.riotApi).toMatchObject({
      reason: expect.stringContaining('código'),
      action: expect.stringContaining('bienvenida'),
    });
  });

  it('código revocado: se pide de nuevo con un aviso claro (no queda «conectando»)', async () => {
    const { access, state, monitor } = await setup();
    access.invalidate('Tu código ya no vale. Pedí uno nuevo.');
    await monitor.check();
    expect(access.status()).toMatchObject({
      signedIn: false,
      notice: expect.stringContaining('código'),
    });
    expect(state.connections.riotApi).toBe('disconnected');
  });

  it('proxy caído: motivo de red y «Revisá tu internet»', async () => {
    const { state, monitor } = await setup({}, false, () => 'http://127.0.0.1:1');
    const steps = await monitor.check();
    expect(steps[0]).toMatchObject({ id: 'proxy', ok: false });
    expect(state.connectionDetails.riotApi?.action).toContain('internet');
  });
});
