import type { ProxyConfig } from './config.js';
import type { KV } from './kv.js';

/**
 * Controles en caliente que cambia el panel de admin (sin redeploy): kill switch y versión mínima.
 * Viven en Redis (`admin:control`) y pisan a las variables de entorno (`PROXY_DISABLED`, `MIN_APP_VERSION`) cuando están definidos.
 */
export interface Control {
  /** `undefined` = vale la variable de entorno. */
  disabled?: boolean;
  /** `undefined` = vale la variable de entorno; `null` = sin mínimo. */
  minVersion?: string | null;
  updatedAt?: number;
}

const KEY = 'admin:control';
const TTL_MS = 5_000;
const memo = new WeakMap<KV, { at: number; value: Control }>();

export async function readControl(kv: KV, now = Date.now()): Promise<Control> {
  const hit = memo.get(kv);
  if (hit && now - hit.at < TTL_MS && now >= hit.at) return hit.value;
  let value: Control = {};
  try {
    const raw = await kv.get(KEY);
    if (raw) value = JSON.parse(raw) as Control;
  } catch {
    value = {};
  }
  memo.set(kv, { at: now, value });
  return value;
}

export async function writeControl(kv: KV, patch: Control, now = Date.now()): Promise<Control> {
  const next: Control = { ...(await readControl(kv, now + TTL_MS + 1)), ...patch, updatedAt: now };
  await kv.set(KEY, JSON.stringify(next));
  memo.delete(kv);
  return next;
}

export function applyControl(cfg: ProxyConfig, c: Control): ProxyConfig {
  return {
    ...cfg,
    disabled: c.disabled ?? cfg.disabled,
    minAppVersion: c.minVersion === undefined ? cfg.minAppVersion : c.minVersion || undefined,
  };
}
