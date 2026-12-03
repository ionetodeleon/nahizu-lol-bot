import type { KV } from './kv.js';

/** Registro de acciones del panel de admin: quién, qué y cuándo (se conserva 1 año). */
export interface AuditEntry {
  at: number;
  who: string;
  action: string;
  detail?: string;
}
const TTL = 365 * 86_400;

export async function audit(kv: KV, e: AuditEntry): Promise<void> {
  const id = `${e.at}-${Math.random().toString(36).slice(2, 6)}`;
  await kv.set(`audit:${id}`, JSON.stringify(e), TTL);
  await kv.sadd('audit:index', id);
}

export async function readAudit(kv: KV, limit = 100): Promise<AuditEntry[]> {
  const ids = (await kv.smembers('audit:index')).sort().reverse().slice(0, limit);
  const raws = await kv.mget(ids.map((id) => `audit:${id}`));
  const out: AuditEntry[] = [];
  for (const [i, raw] of raws.entries()) {
    if (!raw) {
      await kv.srem('audit:index', ids[i]!);
      continue;
    }
    out.push(JSON.parse(raw) as AuditEntry);
  }
  return out;
}

/** Errores recientes del proxy (500 internos y fallos de Riot/IA), para la sección «Proxy». Duran 7 días. */
export interface ProxyError {
  at: number;
  scope: string;
  message: string;
}
export async function recordError(
  kv: KV,
  scope: string,
  message: string,
  now = Date.now(),
): Promise<void> {
  const id = `${now}-${Math.random().toString(36).slice(2, 6)}`;
  await kv.set(
    `err:${id}`,
    JSON.stringify({ at: now, scope, message: message.slice(0, 300) }),
    7 * 86_400,
  );
  await kv.sadd('err:index', id);
}
export async function recentErrors(kv: KV, limit = 30): Promise<ProxyError[]> {
  const ids = (await kv.smembers('err:index')).sort().reverse().slice(0, limit);
  const raws = await kv.mget(ids.map((id) => `err:${id}`));
  const out: ProxyError[] = [];
  for (const [i, raw] of raws.entries()) {
    if (!raw) {
      await kv.srem('err:index', ids[i]!);
      continue;
    }
    out.push(JSON.parse(raw) as ProxyError);
  }
  return out;
}
