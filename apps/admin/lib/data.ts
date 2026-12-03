/**
 * Lectura de datos del panel: todo sale de Redis (el mismo que usa el proxy) con los módulos del proxy. Funciones puras con `kv`
 * por parámetro para poder probarlas con Redis en memoria.
 */
import { listRows, type InviteRow } from '../../proxy/src/admin.js';
import {
  readAudit,
  recentErrors,
  type AuditEntry,
  type ProxyError,
} from '../../proxy/src/audit.js';
import { REGIONS } from '../../proxy/src/riot-routes.js';
import type { ProxyConfig } from '../../proxy/src/config.js';
import { readControl, type Control } from '../../proxy/src/control.js';
import { listTickets, type Ticket } from '../../proxy/src/feedback.js';
import { allInvites } from '../../proxy/src/invites.js';
import type { KV } from '../../proxy/src/kv.js';
import { readMetrics, weeklyActive, type DayMetrics } from '../../proxy/src/telemetry.js';
import { dayIndex, dayLabel } from '../../proxy/src/quota.js';

export interface DayPoint {
  day: string;
  value: number;
}

/** Últimos `n` días (el más viejo primero) con su etiqueta `YYYY-MM-DD`, en la zona del grupo. */
export function lastDays(
  cfg: ProxyConfig,
  n: number,
  now = Date.now(),
): Array<{ idx: number; day: string }> {
  const today = dayIndex(now, cfg.tzOffsetMin);
  return Array.from({ length: n }, (_, i) => today - (n - 1 - i)).map((idx) => ({
    idx,
    day: dayLabel(idx),
  }));
}

export interface InviteView extends InviteRow {
  /** Versiones de la app que usan las instalaciones de este código. */
  versions: string[];
  /** Pedidos de los últimos 7 días (más viejo primero). */
  riotSeries: DayPoint[];
  llmSeries: DayPoint[];
  riotPerMin: number | null;
  llmPerDay: number | null;
  maxUses: number;
  expiresAt: number | null;
}

export async function loadInvites(
  kv: KV,
  cfg: ProxyConfig,
  now = Date.now(),
): Promise<InviteView[]> {
  const rows = await listRows(kv, cfg, now);
  const invites = new Map((await allInvites(kv)).map((i) => [i.code, i]));
  const days = lastDays(cfg, 7, now);
  const out: InviteView[] = [];
  for (const r of rows) {
    const inv = invites.get(r.code);
    const versions = new Set<string>();
    for (const id of await kv.smembers(`invite:${r.code}:installs`)) {
      const v = await kv.get(`install:${id}:ver`);
      if (v) versions.add(v);
    }
    const series = async (kind: 'riot' | 'llm') => {
      const pts: DayPoint[] = [];
      for (const d of days)
        pts.push({
          day: d.day,
          value: Number((await kv.get(`ud:${r.code}:${d.idx}:${kind}`)) ?? 0),
        });
      return pts;
    };
    out.push({
      ...r,
      versions: [...versions].sort(),
      riotSeries: await series('riot'),
      llmSeries: await series('llm'),
      riotPerMin: inv?.riotPerMin ?? null,
      llmPerDay: inv?.llmPerDay ?? null,
      maxUses: inv?.maxUses ?? 1,
      expiresAt: inv?.expiresAt ?? null,
    });
  }
  return out.sort((a, b) => (b.lastUsedAt ?? 0) - (a.lastUsedAt ?? 0));
}

export interface WindowUsage {
  region: string;
  seconds: number;
  used: number;
  limit: number;
  pct: number;
  alert: boolean;
}

/** Uso del límite de Riot por ventana y región (suma ponderada como la del proxy). */
export async function loadRiotWindows(
  kv: KV,
  cfg: ProxyConfig,
  now = Date.now(),
): Promise<WindowUsage[]> {
  const out: WindowUsage[] = [];
  for (const region of REGIONS)
    for (const [limit, seconds] of cfg.riotLimits) {
      const span = seconds * 1000;
      const bucket = Math.floor(now / span);
      const into = (now % span) / span;
      const prev = Number((await kv.get(`rl:${region}:${seconds}:${bucket - 1}`)) ?? 0);
      const cur = Number((await kv.get(`rl:${region}:${seconds}:${bucket}`)) ?? 0);
      const used = Math.round(cur + prev * (1 - into));
      const pct = limit ? Math.round((used / limit) * 100) : 0;
      out.push({ region, seconds, used, limit, pct, alert: pct >= 80 });
    }
  return out;
}

export interface ProxyView {
  llmToday: number;
  llmGlobalLimit: number;
  llmFreeLimit: number;
  denied: Record<string, number>;
  windows: WindowUsage[];
  errors: ProxyError[];
  control: Control;
}

export async function loadProxy(
  kv: KV,
  cfg: ProxyConfig,
  llmFree: number,
  now = Date.now(),
): Promise<ProxyView> {
  const day = dayIndex(now, cfg.tzOffsetMin);
  const denied: Record<string, number> = {};
  for (const s of ['riot_minute', 'riot_global', 'llm_day', 'llm_global'])
    denied[s] = Number((await kv.get(`qd:${day}:${s}`)) ?? 0);
  return {
    llmToday: Number((await kv.get(`qlg:${day}`)) ?? 0),
    llmGlobalLimit: cfg.globalLlmPerDay,
    llmFreeLimit: llmFree,
    denied,
    windows: await loadRiotWindows(kv, cfg, now),
    errors: await recentErrors(kv, 30),
    control: await readControl(kv, now),
  };
}

export interface MetricsView {
  days: Array<{ day: string; active: number; games: number }>;
  weekly: number;
  today: DayMetrics;
  top: {
    modes: Array<[string, number]>;
    champions: Array<[string, number]>;
    features: Array<[string, number]>;
  };
}

/** Métricas anónimas de los últimos `n` días y los más usados del período. */
export async function loadMetrics(
  kv: KV,
  cfg: ProxyConfig,
  n = 14,
  now = Date.now(),
): Promise<MetricsView> {
  const days = lastDays(cfg, n, now);
  const per: DayMetrics[] = [];
  for (const d of days) per.push(await readMetrics(kv, d.day));
  const sum = new Map<string, number>();
  for (const m of per)
    for (const [k, v] of Object.entries(m.counters)) sum.set(k, (sum.get(k) ?? 0) + v);
  const top = (type: string): Array<[string, number]> =>
    [...sum.entries()]
      .filter(([k]) => k.startsWith(`${type}:`))
      .map(([k, v]) => [k.slice(type.length + 1), v] as [string, number])
      .sort((a, b) => b[1] - a[1])
      .slice(0, 10);
  return {
    days: per.map((m) => ({
      day: m.day,
      active: m.active,
      games: m.counters['game:analyzed'] ?? 0,
    })),
    weekly: await weeklyActive(
      kv,
      days.slice(-7).map((d) => d.day),
    ),
    today: per[per.length - 1] ?? { day: days[days.length - 1]!.day, active: 0, counters: {} },
    top: { modes: top('mode'), champions: top('champion'), features: top('feature') },
  };
}

export interface VersionRow {
  version: string;
  installs: number;
}
export async function loadVersions(kv: KV): Promise<VersionRow[]> {
  const out: VersionRow[] = [];
  for (const v of await kv.smembers('vers'))
    out.push({ version: v, installs: (await kv.smembers(`ver:${v}`)).length });
  const key = (s: string) => s.split('.').map((x) => Number(x) || 0);
  return out.sort((a, b) => {
    const x = key(a.version);
    const y = key(b.version);
    for (let i = 0; i < 3; i++) if ((y[i] ?? 0) !== (x[i] ?? 0)) return (y[i] ?? 0) - (x[i] ?? 0);
    return 0;
  });
}

export const loadTickets = (kv: KV): Promise<Ticket[]> => listTickets(kv);
export const loadAudit = (kv: KV, limit = 200): Promise<AuditEntry[]> => readAudit(kv, limit);
