import { loadConfig, type ProxyConfig } from './config.js';
import { applyControl, readControl } from './control.js';
import { upstash, type KV } from './kv.js';

export const PROXY_VERSION = '0.2.1';

export interface Health {
  ok: boolean;
  service: 'nahizu-proxy';
  version: string;
  /** Kill switch (`PROXY_DISABLED`). */
  disabled: boolean;
  /** Qué variables de entorno están cargadas (solo sí/no: nunca los valores). */
  configured: { riotKey: boolean; llmKey: boolean; upstash: boolean };
  /** Versión mínima de la app que atiende el proxy (la instalada que sea menor muestra "Actualizá para seguir"). `null` = sin mínimo. */
  minVersion: string | null;
  /** Resultado de hablar con Upstash: `ok`, `error` o `missing` (faltan las variables). */
  redis: 'ok' | 'error' | 'missing';
  /** Cosas que faltan para que ande (vacío = todo bien). */
  problems: string[];
}

/**
 * Estado del proxy para `GET /api/health` (sin sesión, sin secretos): sirve para comprobar el deploy de Vercel.
 * No depende de que Redis esté bien: si faltan variables o Upstash no contesta, lo dice en vez de fallar.
 */
export async function healthCheck(
  env: Record<string, string | undefined> = process.env,
  makeKv: (url: string, token: string) => KV = upstash,
): Promise<Health> {
  let cfg: ProxyConfig = loadConfig(env);
  const url = env.UPSTASH_REDIS_REST_URL;
  const token = env.UPSTASH_REDIS_REST_TOKEN;
  let redis: Health['redis'] = 'missing';
  if (url && token) {
    try {
      const kv = makeKv(url, token);
      await kv.set('health:ping', '1', 30);
      redis = (await kv.get('health:ping')) === '1' ? 'ok' : 'error';
      if (redis === 'ok') cfg = applyControl(cfg, await readControl(kv)); // kill switch y mínimo puestos desde el panel
    } catch {
      redis = 'error';
    }
  }
  const problems: string[] = [];
  if (!cfg.riotApiKey) problems.push('Falta RIOT_API_KEY');
  if (!cfg.llmApiKey) problems.push('Falta LLM_API_KEY (la IA no va a andar)');
  if (redis === 'missing')
    problems.push('Faltan UPSTASH_REDIS_REST_URL y UPSTASH_REDIS_REST_TOKEN');
  if (redis === 'error') problems.push('Upstash no contesta: revisá la URL y el token');
  if (cfg.disabled) problems.push('PROXY_DISABLED está activo (kill switch): todo responde 503');
  return {
    ok: redis === 'ok' && !cfg.disabled,
    service: 'nahizu-proxy',
    version: PROXY_VERSION,
    disabled: cfg.disabled,
    minVersion: cfg.minAppVersion ?? null,
    configured: { riotKey: !!cfg.riotApiKey, llmKey: !!cfg.llmApiKey, upstash: !!(url && token) },
    redis,
    problems,
  };
}
