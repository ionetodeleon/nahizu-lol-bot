import { upstash, type KV } from '../../proxy/src/kv.js';

let cached: KV | null = null;
let demo: Promise<KV> | null = null;
/** Redis de Upstash (el mismo que usa el proxy). Si faltan las variables, el panel lo avisa en pantalla. */
export function getKV(): KV {
  if (cached) return cached;
  if (process.env.ADMIN_DEMO === '1' && !process.env.UPSTASH_REDIS_REST_URL) {
    // Datos de mentira (solo desarrollo y verificación): se cargan una vez.
    demo ??= import('./demo').then((m) => m.demoKV());
    return lazy(demo);
  }
  const url = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token) throw new Error('Faltan UPSTASH_REDIS_REST_URL y UPSTASH_REDIS_REST_TOKEN.');
  cached = upstash(url, token);
  return cached;
}

/** KV que espera a que carguen los datos de mentira (los llamados son async, así que alcanza con encadenar). */
function lazy(p: Promise<KV>): KV {
  const k = async () => await p;
  return {
    get: async (a) => (await k()).get(a),
    set: async (a, b, c) => (await k()).set(a, b, c),
    del: async (...a) => (await k()).del(...a),
    incr: async (a, b) => (await k()).incr(a, b),
    incrBy: async (a, b, c) => (await k()).incrBy(a, b, c),
    sadd: async (a, b) => (await k()).sadd(a, b),
    srem: async (a, b) => (await k()).srem(a, b),
    smembers: async (a) => (await k()).smembers(a),
    mget: async (a) => (await k()).mget(a),
    smembersMany: async (a) => (await k()).smembersMany(a),
  };
}
