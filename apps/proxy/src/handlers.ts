import { z } from 'zod';
import type { ProxyConfig } from './config.js';
import { isActive } from './invites.js';
import type { KV } from './kv.js';
import { chargeQuota, dayIndex, type QuotaResult } from './quota.js';
import { riotWindowOk } from './riot-limit.js';
import { resolveRiot, routingOf } from './riot-routes.js';
import { bearer, redeem, verifyToken, type Verified } from './sessions.js';
import { applyControl, readControl } from './control.js';
import { recordError } from './audit.js';
import { FeedbackBody, createTicket } from './feedback.js';
import { MetricsBody, recordMetrics } from './telemetry.js';
import { belowMin } from './version.js';

export interface Deps {
  kv: KV;
  cfg: ProxyConfig;
  fetch?: typeof fetch;
  now?: () => number;
}

const json = (status: number, body: unknown, headers: Record<string, string> = {}): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store', ...headers },
  });

export const UPGRADE_MESSAGE = 'Actualizá para seguir usando Nahizu Sensei';

/** La configuración efectiva: las variables de entorno con los controles en caliente del panel de admin encima. */
async function withControl(deps: Deps): Promise<Deps> {
  const c = await readControl(deps.kv, deps.now?.());
  return { ...deps, cfg: applyControl(deps.cfg, c) };
}

/** 426 si la app que pregunta es más vieja que `MIN_APP_VERSION` (la app manda su versión en `X-Nahizu-Version`). */
function upgradeRequired(req: Request, deps: Deps): Response | null {
  const min = deps.cfg.minAppVersion;
  if (!belowMin(req.headers.get('x-nahizu-version'), min)) return null;
  return json(426, { error: 'upgrade_required', message: UPGRADE_MESSAGE, minVersion: min });
}

/** El kill switch, la versión mínima y la sesión: todo pedido (menos el canje del código) pasa por acá. */
async function gate(req: Request, deps0: Deps): Promise<Verified | Response> {
  const deps = await withControl(deps0);
  if (deps.cfg.disabled)
    return json(503, {
      error: 'disabled',
      message: 'El acceso compartido está apagado por ahora.',
    });
  const old = upgradeRequired(req, deps);
  if (old) return old;
  const v = await verifyToken(deps.kv, bearer(req), deps.now?.());
  if (!v)
    return json(401, {
      error: 'unauthorized',
      message: 'Tu acceso ya no vale: pedí un código nuevo.',
    });
  return v;
}

const quotaResponse = (q: Extract<QuotaResult, { ok: false }>, openAiShape = false): Response =>
  json(
    429,
    openAiShape
      ? { error: { code: `quota_${q.scope}`, type: 'quota', message: q.message } }
      : { error: `quota_${q.scope}`, message: q.message, retryAfterSec: q.retryAfterSec },
    { 'retry-after': String(q.retryAfterSec) },
  );

// ───────── Canje del código
const RedeemBody = z.object({ code: z.string().max(40), installId: z.string().max(80) }).strict();

/** `POST /api/auth/redeem` — con un tope de intentos fallidos por IP por hora (el espacio de códigos es enorme, pero igual). */
export async function handleRedeem(req: Request, deps0: Deps): Promise<Response> {
  const deps = await withControl(deps0);
  if (deps.cfg.disabled)
    return json(503, {
      error: 'disabled',
      message: 'El acceso compartido está apagado por ahora.',
    });
  const old = upgradeRequired(req, deps);
  if (old) return old;
  const now = deps.now?.() ?? Date.now();
  const ip = (req.headers.get('x-forwarded-for') ?? 'local').split(',')[0]!.trim();
  const key = `att:${ip}:${Math.floor(now / 3_600_000)}`;
  if (Number((await deps.kv.get(key)) ?? 0) >= 10)
    return json(
      429,
      { error: 'too_many', message: 'Demasiados intentos. Probá de nuevo en un rato.' },
      { 'retry-after': '3600' },
    );
  const body = RedeemBody.safeParse(await req.json().catch(() => null));
  if (!body.success) return json(400, { error: 'bad_request', message: 'Pedido inválido.' });
  const r = await redeem(deps.kv, body.data.code, body.data.installId, now);
  if (!r.ok) {
    await deps.kv.incr(key, 3600);
    return json(401, { error: 'invalid_code', message: 'Código inválido o ya usado' });
  }
  return json(200, { token: r.token, name: r.name });
}

/** `GET /api/auth/me` — nombre y consumo de hoy (la app muestra "Acceso: Juan · activo"). */
export async function handleMe(req: Request, deps: Deps): Promise<Response> {
  const v = await gate(req, deps);
  if (v instanceof Response) return v;
  const day = dayIndex(deps.now?.() ?? Date.now(), deps.cfg.tzOffsetMin);
  await recordVersion(req, deps, v.session.installId);
  const used = Number((await deps.kv.get(`ud:${v.invite.code}:${day}:llm`)) ?? 0);
  return json(200, {
    name: v.invite.name,
    active: isActive(v.invite),
    llmToday: used,
    llmLimit: v.invite.llmPerDay ?? deps.cfg.defaultLlmPerDay,
  });
}

// ───────── Riot
const sortedQuery = (q: Record<string, string>) =>
  Object.entries(q)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([k, v]) => `${k}=${v}`)
    .join('&');

/** `GET /api/riot/<host>/<ruta de Riot>` — por ejemplo `/api/riot/la2/lol/league/v4/entries/by-puuid/…`. */
export async function handleRiot(req: Request, deps: Deps): Promise<Response> {
  const v = await gate(req, deps);
  if (v instanceof Response) return v;
  if (req.method !== 'GET') return json(405, { error: 'method_not_allowed' });
  const url = new URL(req.url);
  const m = /^\/api\/riot\/([a-z0-9]+)(\/.+)$/.exec(url.pathname);
  if (!m) return json(404, { error: 'not_found' });
  const r = resolveRiot(m[1]!, m[2]!, url.searchParams);
  if (!r)
    return json(404, { error: 'not_found', message: 'Ese pedido no está permitido en el proxy.' });
  if ('error' in r) return json(400, { error: 'bad_request', message: r.error });
  if (!deps.cfg.riotApiKey)
    return json(503, { error: 'not_configured', message: 'Falta la key de Riot en el proxy.' });

  const cacheKey = `rc:${r.host}${r.path}?${sortedQuery(r.query)}`;
  if (r.route.ttlSec > 0) {
    const hit = await deps.kv.get(cacheKey);
    if (hit)
      return new Response(hit, {
        status: 200,
        headers: {
          'content-type': 'application/json',
          'x-cache': 'HIT',
          'cache-control': 'no-store',
        },
      });
  }
  const now = deps.now?.() ?? Date.now();
  const q = await chargeQuota(deps.kv, deps.cfg, v.invite, 'riot', now);
  if (!q.ok) return quotaResponse(q);
  const win = await riotWindowOk(deps.kv, routingOf(r.host), deps.cfg.riotLimits, now);
  if (!win.ok)
    return json(
      429,
      {
        error: 'riot_window',
        message: 'Riot está al límite: reintento en unos segundos.',
        retryAfterSec: win.retryAfterSec,
      },
      { 'retry-after': String(win.retryAfterSec) },
    );

  const qs = sortedQuery(r.query);
  const res = await (deps.fetch ?? fetch)(
    `https://${r.host}.api.riotgames.com${r.path}${qs ? `?${qs}` : ''}`,
    {
      headers: { 'X-Riot-Token': deps.cfg.riotApiKey, Accept: 'application/json' },
      signal: AbortSignal.timeout(8000),
    },
  ).catch(() => null);
  if (!res) {
    await recordError(deps.kv, 'riot', 'No pude hablar con Riot', now);
    return json(502, { error: 'upstream_unreachable', message: 'No pude hablar con Riot.' });
  }
  if (res.status >= 500) await recordError(deps.kv, 'riot', `Riot contestó ${res.status}`, now);
  if (res.status === 429) {
    await recordError(deps.kv, 'riot', 'Riot contestó 429 (límite)', now);
    const ra = res.headers.get('retry-after') ?? '5';
    return json(
      429,
      { error: 'riot_429', message: 'Riot pidió esperar.', retryAfterSec: Number(ra) || 5 },
      { 'retry-after': ra },
    );
  }
  if (res.status === 401 || res.status === 403)
    return json(502, {
      error: 'upstream_auth',
      message: 'La key de Riot del proxy no sirve (venció o no tiene permiso).',
    });
  if (res.status === 404)
    return json(404, { error: 'not_found', message: 'Riot no encontró lo pedido.' });
  if (!res.ok)
    return json(res.status >= 500 ? 502 : res.status, {
      error: 'upstream_error',
      status: res.status,
    });
  const text = await res.text();
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return json(502, { error: 'bad_upstream', message: 'Riot contestó algo ilegible.' });
  }
  if (!r.route.output.safeParse(body).success)
    return json(502, { error: 'bad_upstream', message: 'Riot contestó con una forma inesperada.' });
  // Upstash limita el tamaño de cada valor: lo que no entra simplemente no se guarda.
  if (r.route.ttlSec > 0 && text.length < 900_000)
    await deps.kv.set(cacheKey, text, r.route.ttlSec);
  return new Response(text, {
    status: 200,
    headers: { 'content-type': 'application/json', 'x-cache': 'MISS', 'cache-control': 'no-store' },
  });
}

// ───────── IA (compatible con OpenAI: la app solo cambia la URL base y usa el token como key)
const Message = z.object({
  role: z.enum(['system', 'user', 'assistant', 'developer']),
  content: z.string().max(60_000),
});
const ChatBody = z
  .object({
    model: z.string(),
    messages: z.array(Message).min(1).max(20),
    temperature: z.number().min(0).max(2).optional(),
    top_p: z.number().min(0).max(1).optional(),
    max_tokens: z.number().int().min(1).optional(),
    max_completion_tokens: z.number().int().min(1).optional(),
    response_format: z.object({}).passthrough().optional(),
    reasoning_effort: z.enum(['low', 'medium', 'high']).optional(),
    stream: z.literal(false).optional(),
  })
  .strict();

const ChatOut = z.object({ choices: z.array(z.object({}).passthrough()).min(1) }).passthrough();

const llmError = (status: number, code: string, message: string) =>
  json(status, { error: { code, type: 'proxy', message } });

/** `POST /api/llm/v1/chat/completions` */
export async function handleChat(req: Request, deps: Deps): Promise<Response> {
  const v = await gate(req, deps);
  if (v instanceof Response) return v;
  if (req.method !== 'POST') return json(405, { error: 'method_not_allowed' });
  if (!deps.cfg.llmApiKey)
    return llmError(503, 'not_configured', 'Falta la key de IA en el proxy.');
  const parsed = ChatBody.safeParse(await req.json().catch(() => null));
  if (!parsed.success)
    return llmError(
      400,
      'bad_request',
      `Pedido inválido: ${parsed.error.issues[0]?.message ?? '?'}`,
    );
  const body = parsed.data;
  if (!deps.cfg.llmModels.includes(body.model))
    return llmError(400, 'model_not_allowed', 'Ese modelo no está permitido en el proxy.');
  const cap = deps.cfg.llmMaxTokens;
  if ((body.max_tokens ?? 0) > cap || (body.max_completion_tokens ?? 0) > cap)
    return llmError(400, 'too_many_tokens', `El tope de respuesta es ${cap} tokens.`);
  const q = await chargeQuota(deps.kv, deps.cfg, v.invite, 'llm', deps.now?.());
  if (!q.ok) return quotaResponse(q, true);
  const res = await (deps.fetch ?? fetch)(`${deps.cfg.llmBaseUrl}/chat/completions`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${deps.cfg.llmApiKey}` },
    body: JSON.stringify({
      ...body,
      ...(body.max_tokens === undefined && body.max_completion_tokens === undefined
        ? { max_completion_tokens: cap }
        : {}),
    }),
    signal: AbortSignal.timeout(25_000),
  }).catch(() => null);
  if (!res) return llmError(502, 'upstream_unreachable', 'No pude hablar con la IA.');
  const text = await res.text();
  if (res.status === 429)
    return json(
      429,
      { error: { code: 'upstream_rate_limit', type: 'proxy', message: 'La IA pidió esperar.' } },
      { 'retry-after': res.headers.get('retry-after') ?? '5' },
    );
  if (res.status === 401 || res.status === 403)
    return llmError(502, 'upstream_auth', 'La key de IA del proxy no sirve.');
  if (!res.ok) {
    await recordError(deps.kv, 'llm', `La IA contestó ${res.status}`, deps.now?.());
  }
  if (!res.ok)
    return llmError(
      res.status >= 500 ? 502 : 400,
      'upstream_error',
      `La IA contestó ${res.status}.`,
    );
  let out: unknown;
  try {
    out = JSON.parse(text);
  } catch {
    return llmError(502, 'bad_upstream', 'La IA contestó algo ilegible.');
  }
  if (!ChatOut.safeParse(out).success)
    return llmError(502, 'bad_upstream', 'La IA contestó con una forma inesperada.');
  return new Response(text, {
    status: 200,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
  });
}

const MAX_AUDIO = 4 * 1024 * 1024;
const TRANSCRIBE_MODELS = ['whisper-large-v3-turbo', 'whisper-large-v3'];

/** `POST /api/llm/v1/audio/transcriptions` (multipart: `file` + `model`), con tope de tamaño. */
export async function handleTranscribe(req: Request, deps: Deps): Promise<Response> {
  const v = await gate(req, deps);
  if (v instanceof Response) return v;
  if (req.method !== 'POST') return json(405, { error: 'method_not_allowed' });
  if (!deps.cfg.llmApiKey)
    return llmError(503, 'not_configured', 'Falta la key de IA en el proxy.');
  if (Number(req.headers.get('content-length') ?? 0) > MAX_AUDIO + 4096)
    return llmError(413, 'too_large', 'El audio es demasiado grande (máximo 4 MB).');
  const form = await req.formData().catch(() => null);
  const file = form?.get('file');
  const model = String(form?.get('model') ?? '');
  if (!form || !(file instanceof Blob))
    return llmError(400, 'bad_request', 'Falta el archivo de audio.');
  if (file.size > MAX_AUDIO)
    return llmError(413, 'too_large', 'El audio es demasiado grande (máximo 4 MB).');
  if (!TRANSCRIBE_MODELS.includes(model))
    return llmError(400, 'model_not_allowed', 'Ese modelo no está permitido en el proxy.');
  const q = await chargeQuota(deps.kv, deps.cfg, v.invite, 'llm', deps.now?.());
  if (!q.ok) return quotaResponse(q, true);
  const out = new FormData();
  out.set('file', file, (file as File).name || 'audio.webm');
  out.set('model', model);
  const lang = form.get('language');
  if (typeof lang === 'string' && /^[a-z]{2}$/.test(lang)) out.set('language', lang);
  const res = await (deps.fetch ?? fetch)(`${deps.cfg.llmBaseUrl}/audio/transcriptions`, {
    method: 'POST',
    headers: { authorization: `Bearer ${deps.cfg.llmApiKey}` },
    body: out,
    signal: AbortSignal.timeout(25_000),
  }).catch(() => null);
  if (!res) return llmError(502, 'upstream_unreachable', 'No pude hablar con la IA.');
  const text = await res.text();
  if (!res.ok) {
    await recordError(deps.kv, 'llm', `La IA contestó ${res.status}`, deps.now?.());
  }
  if (!res.ok)
    return llmError(
      res.status >= 500 ? 502 : 400,
      'upstream_error',
      `La IA contestó ${res.status}.`,
    );
  const body = z
    .object({ text: z.string() })
    .passthrough()
    .safeParse(JSON.parse(text || 'null'));
  if (!body.success)
    return llmError(502, 'bad_upstream', 'La IA contestó con una forma inesperada.');
  return new Response(text, {
    status: 200,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
  });
}

// ───────── Versión instalada, métricas anónimas y feedback

/** Anota qué versión tiene cada instalación (el panel de admin muestra «instalaciones por versión»). */
async function recordVersion(req: Request, deps: Deps, installId: string): Promise<void> {
  const ver = req.headers.get('x-nahizu-version');
  if (!ver || !/^\d+\.\d+\.\d+$/.test(ver)) return;
  const prev = await deps.kv.get(`install:${installId}:ver`);
  if (prev && prev !== ver) await deps.kv.srem(`ver:${prev}`, installId);
  await deps.kv.set(`install:${installId}:ver`, ver, 400 * 86_400);
  await deps.kv.sadd(`ver:${ver}`, installId);
  await deps.kv.sadd('vers', ver);
}

/** `POST /api/metrics` — contadores anónimos agregados (partidas, modos, campeones, funciones). */
export async function handleMetrics(req: Request, deps: Deps): Promise<Response> {
  const v = await gate(req, deps);
  if (v instanceof Response) return v;
  if (req.method !== 'POST') return json(405, { error: 'method_not_allowed' });
  const body = MetricsBody.safeParse(await req.json().catch(() => null));
  if (!body.success) return json(400, { error: 'bad_request', message: 'Pedido inválido.' });
  const now = deps.now?.() ?? Date.now();
  await recordVersion(req, deps, v.session.installId);
  await recordMetrics(deps.kv, v.session.installId, body.data, dayIndex(now, deps.cfg.tzOffsetMin));
  return json(200, { ok: true });
}

/** `POST /api/feedback` — «Reportar problema» de la app (como mucho 5 por día por código). */
export async function handleFeedback(req: Request, deps: Deps): Promise<Response> {
  const v = await gate(req, deps);
  if (v instanceof Response) return v;
  if (req.method !== 'POST') return json(405, { error: 'method_not_allowed' });
  if (Number(req.headers.get('content-length') ?? 0) > 600_000)
    return json(413, { error: 'too_large', message: 'El reporte es demasiado grande.' });
  const now = deps.now?.() ?? Date.now();
  const day = dayIndex(now, deps.cfg.tzOffsetMin);
  if ((await deps.kv.incr(`fbq:${v.invite.code}:${day}`, 2 * 86_400)) > 5)
    return json(429, {
      error: 'too_many',
      message: 'Ya mandaste varios reportes hoy. Probá mañana.',
    });
  const body = FeedbackBody.safeParse(await req.json().catch(() => null));
  if (!body.success)
    return json(400, {
      error: 'bad_request',
      message: 'Contanos qué pasó (mínimo unas palabras).',
    });
  const t = await createTicket(deps.kv, body.data, v.invite.name, now);
  return json(200, { ok: true, id: t.id });
}
