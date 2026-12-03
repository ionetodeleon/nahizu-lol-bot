import type { ProxyConfig } from './config.js';
import type { Invite } from './invites.js';
import type { KV } from './kv.js';

export type Kind = 'riot' | 'llm';

export type QuotaResult =
  | { ok: true }
  | {
      ok: false;
      /** Qué tope se alcanzó. */
      scope: 'riot_minute' | 'riot_global' | 'llm_day' | 'llm_global';
      retryAfterSec: number;
      message: string;
    };

/** Índice del día según la zona del grupo (LAS = UTC−3): el tope de IA se renueva a medianoche de allá. */
export const dayIndex = (now: number, tzOffsetMin: number): number =>
  Math.floor((now + tzOffsetMin * 60_000) / 86_400_000);
export const dayLabel = (idx: number): string =>
  new Date(idx * 86_400_000).toISOString().slice(0, 10);

/**
 * Cuenta un pedido contra las cuotas del código y las globales. Si alguna se pasó NO se cuenta y se devuelve cuál fue.
 * (Los contadores son atómicos pero la comprobación no: con muchos pedidos simultáneos puede pasarse por muy poco, aceptable para un grupo chico.)
 */
export async function chargeQuota(
  kv: KV,
  cfg: ProxyConfig,
  invite: Invite,
  kind: Kind,
  now = Date.now(),
): Promise<QuotaResult> {
  const day = dayIndex(now, cfg.tzOffsetMin);
  const denied = async (r: Extract<QuotaResult, { ok: false }>) => {
    await kv.incr(`qd:${day}:${r.scope}`, 3 * 86_400); // topes alcanzados hoy (panel de admin)
    return r;
  };
  if (kind === 'riot') {
    const minute = Math.floor(now / 60_000);
    const limit = invite.riotPerMin ?? cfg.defaultRiotPerMin;
    const mine = await kv.incr(`qr:${invite.code}:${minute}`, 120);
    const glob = await kv.incr(`qrg:${minute}`, 120);
    const retry = Math.max(1, 60 - Math.floor((now % 60_000) / 1000));
    if (glob > cfg.globalRiotPerMin)
      return denied({
        ok: false,
        scope: 'riot_global',
        retryAfterSec: retry,
        message: 'El proxy está atendiendo a mucha gente: reintento en unos segundos.',
      });
    if (mine > limit)
      return denied({
        ok: false,
        scope: 'riot_minute',
        retryAfterSec: retry,
        message: `Llegaste al límite de pedidos a Riot por minuto (${limit}): reintento en unos segundos.`,
      });
  } else {
    const limit = invite.llmPerDay ?? cfg.defaultLlmPerDay;
    const mine = await kv.incr(`ql:${invite.code}:${day}`, 3 * 86_400);
    const glob = await kv.incr(`qlg:${day}`, 3 * 86_400);
    const retry = Math.max(
      60,
      Math.floor(86_400 - ((now + cfg.tzOffsetMin * 60_000) % 86_400_000) / 1000),
    );
    if (glob > cfg.globalLlmPerDay)
      return denied({
        ok: false,
        scope: 'llm_global',
        retryAfterSec: retry,
        message: 'La IA compartida llegó a su tope de hoy.',
      });
    if (mine > limit)
      return denied({
        ok: false,
        scope: 'llm_day',
        retryAfterSec: retry,
        message: 'Llegaste al límite de IA de hoy, seguís con recomendaciones del motor.',
      });
  }
  // Estadísticas para `proxy:invite listar` (consumo del día y total).
  await kv.incr(`ut:${invite.code}:${kind}`, 400 * 86_400);
  await kv.incr(`ud:${invite.code}:${day}:${kind}`, 3 * 86_400);
  await kv.set(`invite:${invite.code}:last`, String(now));
  return { ok: true };
}

export interface Usage {
  riotToday: number;
  llmToday: number;
  riotTotal: number;
  llmTotal: number;
  lastUsedAt: number | null;
  firstUsedAt: number | null;
  installs: number;
}

/** Uso de varios códigos con DOS viajes a Redis (un `mget` y un pipeline de sets) en vez de siete por código. */
export async function usageMany(
  kv: KV,
  codes: string[],
  cfg: ProxyConfig,
  now = Date.now(),
): Promise<Map<string, Usage>> {
  const day = dayIndex(now, cfg.tzOffsetMin);
  const keys = codes.flatMap((c) => [
    `ud:${c}:${day}:riot`,
    `ud:${c}:${day}:llm`,
    `ut:${c}:riot`,
    `ut:${c}:llm`,
    `invite:${c}:last`,
    `invite:${c}:first`,
  ]);
  const [vals, installs] = await Promise.all([
    kv.mget(keys),
    kv.smembersMany(codes.map((c) => `invite:${c}:installs`)),
  ]);
  const out = new Map<string, Usage>();
  codes.forEach((c, i) => {
    const v = vals.slice(i * 6, i * 6 + 6);
    const n = (x: string | null | undefined) => Number(x ?? 0);
    out.set(c, {
      riotToday: n(v[0]),
      llmToday: n(v[1]),
      riotTotal: n(v[2]),
      llmTotal: n(v[3]),
      lastUsedAt: v[4] ? Number(v[4]) : null,
      firstUsedAt: v[5] ? Number(v[5]) : null,
      installs: installs[i]?.length ?? 0,
    });
  });
  return out;
}

export async function usageOf(
  kv: KV,
  code: string,
  cfg: ProxyConfig,
  now = Date.now(),
): Promise<Usage> {
  return (await usageMany(kv, [code], cfg, now)).get(code)!;
}
