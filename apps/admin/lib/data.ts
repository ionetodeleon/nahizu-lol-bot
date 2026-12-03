/**
 * Lectura de datos del panel: todo sale de Redis (el mismo que usa el proxy) con los módulos del proxy. Funciones puras con `kv`
 * por parámetro para poder probarlas con Redis en memoria.
 */
import { buildRows, type InviteRow } from '../../proxy/src/admin.js';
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
import { readMetricsMany, weeklyActive, type DayMetrics } from '../../proxy/src/telemetry.js';
import { dayIndex, dayLabel, usageMany } from '../../proxy/src/quota.js';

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
  const invites = await allInvites(kv);
  const codes = invites.map((i) => i.code);
  const days = lastDays(cfg, 7, now);
  const kinds = ['riot', 'llm'] as const;
  // Todo lo que no depende de lo demás va junto: uso, series de 7 días y las instalaciones de cada código.
  const [usage, seriesVals, installs] = await Promise.all([
    usageMany(kv, codes, cfg, now),
    kv.mget(codes.flatMap((c) => kinds.flatMap((k) => days.map((d) => `ud:${c}:${d.idx}:${k}`)))),
    kv.smembersMany(codes.map((c) => `invite:${c}:installs`)),
  ]);
  const ids = [...new Set(installs.flat())];
  const verVals = await kv.mget(ids.map((id) => `install:${id}:ver`));
  const verOf = new Map(ids.map((id, i) => [id, verVals[i] ?? null]));
  const rows = buildRows(invites, usage, now);
  const per = days.length;
  const out: InviteView[] = rows.map((r, ci) => {
    const inv = invites[ci]!;
    const point = (kindIdx: number): DayPoint[] =>
      days.map((d, di) => ({
        day: d.day,
        value: Number(seriesVals[ci * 2 * per + kindIdx * per + di] ?? 0),
      }));
    const versions = new Set<string>();
    for (const id of installs[ci] ?? []) {
      const v = verOf.get(id);
      if (v) versions.add(v);
    }
    return {
      ...r,
      versions: [...versions].sort(),
      riotSeries: point(0),
      llmSeries: point(1),
      riotPerMin: inv.riotPerMin ?? null,
      llmPerDay: inv.llmPerDay ?? null,
      maxUses: inv.maxUses ?? 1,
      expiresAt: inv.expiresAt ?? null,
    };
  });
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
  const specs = REGIONS.flatMap((region) =>
    cfg.riotLimits.map(([limit, seconds]) => {
      const span = seconds * 1000;
      const bucket = Math.floor(now / span);
      return { region, limit, seconds, into: (now % span) / span, bucket };
    }),
  );
  const vals = await kv.mget(
    specs.flatMap((s) => [
      `rl:${s.region}:${s.seconds}:${s.bucket - 1}`,
      `rl:${s.region}:${s.seconds}:${s.bucket}`,
    ]),
  );
  return specs.map((s, i) => {
    const prev = Number(vals[i * 2] ?? 0);
    const cur = Number(vals[i * 2 + 1] ?? 0);
    const used = Math.round(cur + prev * (1 - s.into));
    const pct = s.limit ? Math.round((used / s.limit) * 100) : 0;
    return { region: s.region, seconds: s.seconds, used, limit: s.limit, pct, alert: pct >= 80 };
  });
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
  const scopes = ['riot_minute', 'riot_global', 'llm_day', 'llm_global'];
  const [counts, windows, errors, control] = await Promise.all([
    kv.mget([...scopes.map((s) => `qd:${day}:${s}`), `qlg:${day}`]),
    loadRiotWindows(kv, cfg, now),
    recentErrors(kv, 30),
    readControl(kv, now),
  ]);
  const denied: Record<string, number> = {};
  scopes.forEach((s, i) => (denied[s] = Number(counts[i] ?? 0)));
  return {
    llmToday: Number(counts[scopes.length] ?? 0),
    llmGlobalLimit: cfg.globalLlmPerDay,
    llmFreeLimit: llmFree,
    denied,
    windows,
    errors,
    control,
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
  const [per, weekly] = await Promise.all([
    readMetricsMany(
      kv,
      days.map((d) => d.day),
    ),
    weeklyActive(
      kv,
      days.slice(-7).map((d) => d.day),
    ),
  ]);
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
    weekly,
    today: per[per.length - 1] ?? { day: days[days.length - 1]!.day, active: 0, counters: {} },
    top: { modes: top('mode'), champions: top('champion'), features: top('feature') },
  };
}

export interface VersionRow {
  version: string;
  installs: number;
}
export async function loadVersions(kv: KV): Promise<VersionRow[]> {
  const versions = await kv.smembers('vers');
  const sets = await kv.smembersMany(versions.map((v) => `ver:${v}`));
  const out: VersionRow[] = versions.map((version, i) => ({
    version,
    installs: sets[i]?.length ?? 0,
  }));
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
