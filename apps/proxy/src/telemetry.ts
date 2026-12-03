import crypto from 'node:crypto';
import { z } from 'zod';
import type { KV } from './kv.js';
import { dayLabel } from './quota.js';

/**
 * Métricas anónimas: contadores agregados por día (sin Riot ID, sin código, sin IP). El «usuario activo» es un hash corto del id de
 * instalación (que ya es un identificador aleatorio de la app): sirve para contar, no para identificar a alguien.
 */
export const METRIC_TYPES = ['game', 'mode', 'champion', 'feature'] as const;
export const MetricsBody = z
  .object({
    events: z
      .array(
        z
          .object({
            type: z.enum(METRIC_TYPES),
            key: z.string().regex(/^[\w.-]{1,40}$/),
            n: z.number().int().min(1).max(500).default(1),
          })
          .strict(),
      )
      .max(100),
  })
  .strict();
export type MetricsBody = z.infer<typeof MetricsBody>;

const TTL = 120 * 86_400;
const shortHash = (s: string) =>
  crypto.createHash('sha256').update(`m:${s}`).digest('hex').slice(0, 16);

export async function recordMetrics(
  kv: KV,
  installId: string,
  body: MetricsBody,
  dayIdx: number,
): Promise<void> {
  const day = dayLabel(dayIdx);
  await kv.sadd('m:days', day);
  await kv.sadd(`m:${day}:active`, shortHash(installId));
  for (const e of body.events) {
    const k = `${e.type}:${e.key}`;
    await kv.incrBy(`m:${day}:${k}`, e.n, TTL);
    await kv.sadd(`m:${day}:keys`, k);
  }
}

export interface DayMetrics {
  day: string;
  active: number;
  counters: Record<string, number>;
}

export async function readMetrics(kv: KV, day: string): Promise<DayMetrics> {
  const keys = await kv.smembers(`m:${day}:keys`);
  const counters: Record<string, number> = {};
  for (const k of keys) counters[k] = Number((await kv.get(`m:${day}:${k}`)) ?? 0);
  const active = (await kv.smembers(`m:${day}:active`)).length;
  return { day, active, counters };
}

/** Activos por semana (hashes únicos de los últimos 7 días que terminan en `day`). */
export async function weeklyActive(kv: KV, days: string[]): Promise<number> {
  const all = new Set<string>();
  for (const d of days) for (const h of await kv.smembers(`m:${d}:active`)) all.add(h);
  return all.size;
}
