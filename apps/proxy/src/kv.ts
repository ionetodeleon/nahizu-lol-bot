import { Redis } from '@upstash/redis';

/**
 * Lo mínimo de Redis que usa el proxy. Hay dos implementaciones: Upstash (REST, para Vercel) y una en memoria (tests y desarrollo).
 * Todo se guarda como texto; los contadores usan `incr`.
 */
export interface KV {
  get(key: string): Promise<string | null>;
  /** `exSeconds`: vencimiento. */
  set(key: string, value: string, exSeconds?: number): Promise<void>;
  del(...keys: string[]): Promise<void>;
  /** Suma 1 y devuelve el valor nuevo. Si la clave es nueva, le pone vencimiento. */
  incr(key: string, exSeconds: number): Promise<number>;
  /** Suma `n` y devuelve el valor nuevo (con vencimiento si la clave es nueva). */
  incrBy(key: string, n: number, exSeconds: number): Promise<number>;
  sadd(key: string, member: string): Promise<void>;
  srem(key: string, member: string): Promise<void>;
  smembers(key: string): Promise<string[]>;
  /** Varias claves de una sola vez (un pedido en vez de uno por clave). */
  mget(keys: string[]): Promise<Array<string | null>>;
  /** Los miembros de varios sets en un solo viaje (pipeline). */
  smembersMany(keys: string[]): Promise<string[][]>;
}

export function upstash(url: string, token: string): KV {
  const r = new Redis({ url, token, automaticDeserialization: false });
  return {
    async get(key) {
      const v = await r.get<string | number | null>(key);
      return v === null || v === undefined ? null : String(v);
    },
    async set(key, value, exSeconds) {
      if (exSeconds) await r.set(key, value, { ex: exSeconds });
      else await r.set(key, value);
    },
    async del(...keys) {
      if (keys.length) await r.del(...keys);
    },
    async incr(key, exSeconds) {
      const n = await r.incr(key);
      if (n === 1) await r.expire(key, exSeconds);
      return n;
    },
    async incrBy(key, n, exSeconds) {
      const v = await r.incrby(key, n);
      if (v === n) await r.expire(key, exSeconds);
      return v;
    },
    async sadd(key, member) {
      await r.sadd(key, member);
    },
    async srem(key, member) {
      await r.srem(key, member);
    },
    async smembers(key) {
      return (await r.smembers(key)).map(String);
    },
    async mget(keys) {
      if (keys.length === 0) return [];
      const vals = await r.mget<Array<string | number | null>>(...keys);
      return vals.map((v) => (v === null || v === undefined ? null : String(v)));
    },
    async smembersMany(keys) {
      if (keys.length === 0) return [];
      const p = r.pipeline();
      for (const k of keys) p.smembers(k);
      return ((await p.exec()) as unknown[][]).map((m) => m.map(String));
    },
  };
}

/** Redis en memoria con vencimientos (para tests y para probar el proxy sin Upstash). */
export function memoryKV(now: () => number = Date.now): KV & { size(): number } {
  const data = new Map<string, { v: string; exp: number | null }>();
  const sets = new Map<string, Set<string>>();
  const live = (key: string) => {
    const e = data.get(key);
    if (!e) return undefined;
    if (e.exp !== null && e.exp <= now()) {
      data.delete(key);
      return undefined;
    }
    return e;
  };
  return {
    async get(key) {
      return live(key)?.v ?? null;
    },
    async set(key, value, exSeconds) {
      data.set(key, { v: value, exp: exSeconds ? now() + exSeconds * 1000 : null });
    },
    async del(...keys) {
      for (const k of keys) {
        data.delete(k);
        sets.delete(k);
      }
    },
    async incr(key, exSeconds) {
      const e = live(key);
      const n = (e ? Number(e.v) : 0) + 1;
      data.set(key, { v: String(n), exp: e ? e.exp : now() + exSeconds * 1000 });
      return n;
    },
    async incrBy(key, n, exSeconds) {
      const e = live(key);
      const v = (e ? Number(e.v) : 0) + n;
      data.set(key, { v: String(v), exp: e ? e.exp : now() + exSeconds * 1000 });
      return v;
    },
    async sadd(key, member) {
      sets.set(key, (sets.get(key) ?? new Set()).add(member));
    },
    async srem(key, member) {
      sets.get(key)?.delete(member);
    },
    async smembers(key) {
      return [...(sets.get(key) ?? [])];
    },
    async mget(keys) {
      return keys.map((k) => live(k)?.v ?? null);
    },
    async smembersMany(keys) {
      return keys.map((k) => [...(sets.get(k) ?? [])]);
    },
    size: () => data.size,
  };
}
