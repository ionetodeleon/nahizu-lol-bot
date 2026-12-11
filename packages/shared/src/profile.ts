import { z } from 'zod';

/**
 * Perfil del jugador (pantalla de lobby). Todo sale de la LCU del propio cliente (rango, partidas recientes), así que funciona SIN key de Riot.
 * Las funciones de acá son puras: puntaje de desempeño, insignias, resúmenes, gráfico de LP, radar y paginado.
 */
/** Un jugador de una partida terminada (los 10): para el detalle expandible del historial. Son jugadores de partidas ya jugadas, no de una en curso. */
export const MatchPlayer = z.object({
  teamId: z.number().int(),
  championId: z.number().int(),
  /** `Nombre#TAG` (o el nombre de invocador). */
  name: z.string(),
  puuid: z.string().optional(),
  role: z.string().default(''),
  level: z.number().int().default(0),
  kills: z.number().int(),
  deaths: z.number().int(),
  assists: z.number().int(),
  cs: z.number().int(),
  damage: z.number().default(0),
  items: z.array(z.number().int()).default([]),
  win: z.boolean(),
  /** `true` para el dueño del perfil. */
  me: z.boolean().default(false),
});
export type MatchPlayer = z.infer<typeof MatchPlayer>;

export const ProfileMatch = z.object({
  gameId: z.number(),
  championId: z.number().int(),
  queueId: z.number().int(),
  /** top | jungle | middle | bottom | utility | '' */
  role: z.string(),
  win: z.boolean(),
  kills: z.number().int(),
  deaths: z.number().int(),
  assists: z.number().int(),
  /** Súbditos + monstruos de jungla. */
  cs: z.number().int(),
  durationSec: z.number(),
  gold: z.number().optional(),
  damage: z.number().optional(),
  vision: z.number().optional(),
  items: z.array(z.number().int()).default([]),
  /** ms desde epoch. */
  createdAt: z.number(),
  /** Asesinatos totales de tu equipo (si se conocen: sale del detalle de la partida). Sirve para la participación en las muertes. */
  teamKills: z.number().int().optional(),
  /** Los 10 jugadores (si el origen los trae: la búsqueda de otro jugador sí; el perfil propio los pide al abrir la partida). */
  players: z.array(MatchPlayer).optional(),
  /** Hechizos de invocador (ids), en el orden D, F. Vacío si el origen no los trae. */
  spells: z.array(z.number().int()).default([]),
  /** Runa clave y estilos (árbol principal y secundario). Solo ids: los nombres e íconos salen de Data Dragon. */
  runes: z
    .object({
      keystoneId: z.number().int(),
      primaryStyleId: z.number().int(),
      subStyleId: z.number().int(),
    })
    .nullable()
    .default(null),
});
export type ProfileMatch = z.infer<typeof ProfileMatch>;

export const RankedQueue = z.object({
  queueType: z.string(),
  tier: z.string(),
  division: z.string(),
  lp: z.number().int(),
  wins: z.number().int(),
  losses: z.number().int(),
  hotStreak: z.boolean().default(false),
});
export type RankedQueue = z.infer<typeof RankedQueue>;

export const LpPoint = z.object({
  at: z.number(),
  tier: z.string(),
  division: z.string(),
  lp: z.number().int(),
});
export type LpPoint = z.infer<typeof LpPoint>;

/** Estadísticas por rol de una referencia (la de tu liga, o la aproximada). */
export const RoleStats = z.object({
  games: z.number(),
  csPerMin: z.number(),
  visionPerMin: z.number(),
  deathsPerMin: z.number(),
  kda: z.number(),
  winrate: z.number(),
});
export type RoleStats = z.infer<typeof RoleStats>;

export const Reference = z.object({
  /** Cómo se llama en pantalla ("Oro", "referencia aproximada por rol"). */
  label: z.string(),
  /** `liga` = datos reales de la meta; `aprox` = constantes por rol. */
  source: z.enum(['liga', 'aprox']),
  tier: z.string().nullable(),
  /** Partidas en que se basa (0 si es aproximada). */
  n: z.number().int(),
  perRole: z.record(z.string(), RoleStats),
  /** Mezcla según los roles que juega el jugador. */
  mix: RoleStats,
});
export type Reference = z.infer<typeof Reference>;

export const Mastery = z.object({
  championId: z.number().int(),
  level: z.number().int(),
  points: z.number().int(),
  lastPlayed: z.number().optional(),
});
export type Mastery = z.infer<typeof Mastery>;

/** Cuántas partidas recientes se muestran (fijo: la LCU a veces devuelve una de más). */
export const PROFILE_MATCH_LIMIT = 20;

export const ProfileData = z.object({
  available: z.boolean(),
  /** Por qué no hay datos (cliente cerrado, sin partidas…). */
  reason: z.string().optional(),
  summoner: z
    .object({
      gameName: z.string(),
      tagLine: z.string(),
      level: z.number().int(),
      /** 0 = no se conoce. */
      profileIconId: z.number().int().default(0),
    })
    .nullable(),
  ranked: z.array(RankedQueue).default([]),
  /** Mejor rango de la temporada, si la LCU lo informa. */
  highest: z.object({ tier: z.string(), division: z.string() }).nullable().default(null),
  matches: z.array(ProfileMatch).default([]),
  /** «Jugaste con»: compañeros que se repiten en las últimas partidas (solo la búsqueda de otro jugador lo trae; el propio usa `/api/profile/duos`). */
  playedWith: z
    .array(
      z.object({
        name: z.string(),
        games: z.number().int(),
        wins: z.number().int(),
        winrate: z.number(),
      }),
    )
    .default([]),
  lpHistory: z.array(LpPoint).default([]),
  /** Tus mejores campeones por maestría (de la LCU). */
  masteries: z.array(Mastery).default([]),
  /** Con qué se compara el radar y el foco: la de tu liga si hay muestra en la meta; si no, la aproximada. */
  reference: Reference.nullable().default(null),
  updatedAt: z.number(),
});
export type ProfileData = z.infer<typeof ProfileData>;

// ───────── Ligas
export const TIER_ORDER = [
  'IRON',
  'BRONZE',
  'SILVER',
  'GOLD',
  'PLATINUM',
  'EMERALD',
  'DIAMOND',
  'MASTER',
  'GRANDMASTER',
  'CHALLENGER',
] as const;
const DIV_ORDER = ['IV', 'III', 'II', 'I'];

/** LP "absolutos" para poder graficar subidas de liga: cada división vale 100. */
export function absoluteLp(tier: string, division: string, lp: number): number {
  const t = TIER_ORDER.indexOf(tier.toUpperCase() as (typeof TIER_ORDER)[number]);
  if (t < 0) return lp;
  const apex = t >= TIER_ORDER.indexOf('MASTER');
  const d = apex ? 0 : Math.max(0, DIV_ORDER.indexOf(division.toUpperCase()));
  return t * 400 + d * 100 + lp;
}

/** Serie del gráfico: un punto por cambio de LP, ordenada por fecha. */
export function lpSeries(
  points: readonly LpPoint[],
): Array<{ at: number; value: number; label: string }> {
  return [...points]
    .sort((a, b) => a.at - b.at)
    .map((p) => ({
      at: p.at,
      value: absoluteLp(p.tier, p.division, p.lp),
      label: `${p.tier} ${p.division} · ${p.lp} LP`,
    }));
}

// ───────── Desempeño
/** Referencias APROXIMADAS por rol (no son datos de la liga del jugador): súbditos por minuto y visión por minuto. */
export const ROLE_BENCHMARK: Record<string, { csPerMin: number; visionPerMin: number }> = {
  top: { csPerMin: 6.4, visionPerMin: 0.6 },
  jungle: { csPerMin: 5.4, visionPerMin: 0.8 },
  middle: { csPerMin: 7.0, visionPerMin: 0.6 },
  bottom: { csPerMin: 7.4, visionPerMin: 0.6 },
  utility: { csPerMin: 1.4, visionPerMin: 2.2 },
  '': { csPerMin: 6.0, visionPerMin: 0.8 },
};
const bench = (role: string) => ROLE_BENCHMARK[role] ?? ROLE_BENCHMARK['']!;

export const kdaOf = (m: Pick<ProfileMatch, 'kills' | 'deaths' | 'assists'>): number =>
  (m.kills + m.assists) / Math.max(1, m.deaths);
export const csPerMin = (m: Pick<ProfileMatch, 'cs' | 'durationSec'>): number =>
  m.durationSec > 0 ? m.cs / (m.durationSec / 60) : 0;

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

/**
 * Puntaje de desempeño 0–10 de UNA partida: KDA (hasta 4), farmeo contra la referencia del rol (hasta 3, no cuenta en soporte), pocas muertes (hasta 2) y
 * victoria (1). Es una guía simple y explicable, no un cálculo oficial.
 */
export function performanceScore(m: ProfileMatch): number {
  const b = bench(m.role);
  const kda = clamp(kdaOf(m) / 5, 0, 1) * 4;
  const farm = m.role === 'utility' ? 1.5 : clamp(csPerMin(m) / b.csPerMin, 0, 1.25) * (3 / 1.25);
  const deathsPerMin = m.durationSec > 0 ? m.deaths / (m.durationSec / 60) : 0;
  const surv = clamp(1 - deathsPerMin / 0.4, 0, 1) * 2;
  const win = m.win ? 1 : 0;
  return Math.round(clamp(kda + farm + surv + win, 0, 10) * 10) / 10;
}

export interface Badge {
  id: string;
  label: string;
}
/**
 * Insignias de una partida (solo con lo que informa la LCU). Las positivas miran también las MUERTES (y la victoria): un 15/14/1 derrotado no es "Carry".
 * - Sin muertes: 0 muertes y al menos 5 entre asesinatos y asistencias.
 * - KDA alto: KDA ≥ 5, buena participación (≥ 8 entre asesinatos y asistencias) y como mucho 4 muertes.
 * - Carry: GANÓ, ≥ 8 asesinatos, pocas muertes (≤ 5, o ≤ la mitad de sus asesinatos) y participó en ≥ 15 asesinatos; si se conocen los asesinatos
 *   del equipo, además participó en el 55 % o más.
 */
export function badges(m: ProfileMatch): Badge[] {
  const out: Badge[] = [];
  const ka = m.kills + m.assists;
  if (m.deaths === 0 && ka >= 5) out.push({ id: 'perfect', label: 'Sin muertes' });
  if (kdaOf(m) >= 5 && ka >= 8 && m.deaths <= 4) out.push({ id: 'kda', label: 'KDA alto' });
  const participation = m.teamKills && m.teamKills > 0 ? ka / m.teamKills : null;
  if (
    m.win &&
    m.kills >= 8 &&
    m.deaths <= Math.max(5, Math.floor(m.kills / 2)) &&
    ka >= 15 &&
    (participation === null || participation >= 0.55)
  )
    out.push({ id: 'carry', label: 'Carry' });
  if (m.role !== 'utility' && csPerMin(m) >= bench(m.role).csPerMin + 1.5)
    out.push({ id: 'farm', label: 'Gran farmeo' });
  if (
    m.role === 'utility' &&
    m.vision !== undefined &&
    m.durationSec > 0 &&
    m.vision / (m.durationSec / 60) >= 2.5
  )
    out.push({ id: 'vision', label: 'Visión' });
  if (m.deaths >= 10) out.push({ id: 'feeder', label: 'Muchas muertes' });
  return out;
}

// ───────── Resúmenes
export interface Summary {
  games: number;
  wins: number;
  winrate: number;
  kda: number;
  kills: number;
  deaths: number;
  assists: number;
  csPerMin: number;
  /** Racha actual: + victorias seguidas, − derrotas seguidas (de la más reciente hacia atrás). */
  streak: number;
}
export function summarize(matches: readonly ProfileMatch[]): Summary {
  const n = matches.length;
  const sum = (f: (m: ProfileMatch) => number) => matches.reduce((a, m) => a + f(m), 0);
  const kills = sum((m) => m.kills);
  const deaths = sum((m) => m.deaths);
  const assists = sum((m) => m.assists);
  const sorted = [...matches].sort((a, b) => b.createdAt - a.createdAt);
  let streak = 0;
  for (const m of sorted) {
    if (streak === 0) streak = m.win ? 1 : -1;
    else if (streak > 0 && m.win) streak++;
    else if (streak < 0 && !m.win) streak--;
    else break;
  }
  const mins = sum((m) => m.durationSec) / 60;
  return {
    games: n,
    wins: matches.filter((m) => m.win).length,
    winrate: n ? matches.filter((m) => m.win).length / n : 0,
    kda: (kills + assists) / Math.max(1, deaths),
    kills: n ? kills / n : 0,
    deaths: n ? deaths / n : 0,
    assists: n ? assists / n : 0,
    csPerMin: mins > 0 ? sum((m) => m.cs) / mins : 0,
    streak,
  };
}

export interface ChampionRow {
  championId: number;
  games: number;
  wins: number;
  winrate: number;
  kda: number;
}
export function championTable(matches: readonly ProfileMatch[]): ChampionRow[] {
  const by = new Map<number, ProfileMatch[]>();
  for (const m of matches) by.set(m.championId, [...(by.get(m.championId) ?? []), m]);
  return [...by.entries()]
    .map(([championId, ms]) => {
      const s = summarize(ms);
      return { championId, games: s.games, wins: s.wins, winrate: s.winrate, kda: s.kda };
    })
    .sort((a, b) => b.games - a.games || b.winrate - a.winrate);
}

export function roleDistribution(
  matches: readonly ProfileMatch[],
): Array<{ role: string; games: number; share: number }> {
  const by = new Map<string, number>();
  for (const m of matches) by.set(m.role, (by.get(m.role) ?? 0) + 1);
  return [...by.entries()]
    .map(([role, games]) => ({ role, games, share: matches.length ? games / matches.length : 0 }))
    .sort((a, b) => b.games - a.games);
}

/** Radar de 5 ejes (0–100) de tus últimas partidas contra la referencia del rol: pelea (KDA), farmeo, supervivencia, visión y victorias. */
export const RADAR_AXES = [
  'Pelea (KDA)',
  'Farmeo',
  'Supervivencia',
  'Visión',
  'Victorias',
] as const;
export function radar(matches: readonly ProfileMatch[]): { you: number[]; reference: number[] } {
  if (matches.length === 0) return { you: [0, 0, 0, 0, 0], reference: [50, 50, 50, 50, 50] };
  const mean = (f: (m: ProfileMatch) => number) =>
    matches.reduce((a, m) => a + f(m), 0) / matches.length;
  const kda = clamp(mean(kdaOf) / 5, 0, 1) * 100;
  const farm =
    clamp(
      mean((m) => csPerMin(m) / bench(m.role).csPerMin),
      0,
      1.25,
    ) * 80;
  const surv =
    clamp(1 - mean((m) => (m.durationSec > 0 ? m.deaths / (m.durationSec / 60) : 0)) / 0.4, 0, 1) *
    100;
  const vis =
    clamp(
      mean((m) =>
        m.vision !== undefined && m.durationSec > 0
          ? m.vision / (m.durationSec / 60) / (bench(m.role).visionPerMin * 1.5)
          : 0.5,
      ),
      0,
      1,
    ) * 100;
  const win = (matches.filter((m) => m.win).length / matches.length) * 100;
  // Referencia: una partida "normal" (KDA 2,5, farmeo al 100 % del rol, 0,2 muertes/min, visión al 67 %, 50 % de victorias).
  return { you: [kda, farm, surv, vis, win].map(Math.round), reference: [50, 80, 50, 67, 50] };
}

export function paginate<T>(
  items: readonly T[],
  page: number,
  size: number,
): { rows: T[]; pages: number; page: number } {
  const pages = Math.max(1, Math.ceil(items.length / size));
  const p = clamp(page, 0, pages - 1);
  return { rows: items.slice(p * size, p * size + size), pages, page: p };
}

// ───────── Lectura defensiva de la LCU
const num = (v: unknown, d = 0): number => (typeof v === 'number' && Number.isFinite(v) ? v : d);
const str = (v: unknown, d = ''): string => (typeof v === 'string' ? v : d);
const ROLE_FROM_LANE: Record<string, string> = {
  TOP: 'top',
  JUNGLE: 'jungle',
  MIDDLE: 'middle',
  MID: 'middle',
  BOTTOM: 'bottom',
  BOT: 'bottom',
  UTILITY: 'utility',
  SUPPORT: 'utility',
  NONE: '',
};

/** Rol (`top`, `jungle`, `middle`, `bottom`, `utility`) a partir del `timeline` de un participante de la LCU. */
export function roleFromTimeline(timeline: unknown): string {
  const tl = (timeline ?? {}) as Record<string, unknown>;
  const lane = str(tl.lane).toUpperCase();
  return lane === 'BOTTOM' && str(tl.role).toUpperCase().includes('SUPPORT')
    ? 'utility'
    : (ROLE_FROM_LANE[lane] ?? '');
}

/** `/lol-match-history/v1/products/lol/current-summoner/matches` → partidas. Ignora lo que no entiende (nunca lanza). */
export function parseMatchHistory(raw: unknown): ProfileMatch[] {
  const games = ((raw as { games?: { games?: unknown[] } } | null)?.games?.games ?? []) as Array<
    Record<string, unknown>
  >;
  const out: ProfileMatch[] = [];
  for (const g of games) {
    const p = (g.participants as Array<Record<string, unknown>> | undefined)?.[0];
    const s = (p?.stats ?? {}) as Record<string, unknown>;
    if (!p || typeof g.gameId !== 'number') continue;
    const role = roleFromTimeline(p.timeline);
    const items = [0, 1, 2, 3, 4, 5, 6].map((i) => num(s[`item${i}`])).filter((id) => id > 0);
    const parsed = ProfileMatch.safeParse({
      gameId: g.gameId,
      championId: num(p.championId),
      queueId: num(g.queueId),
      role,
      win: s.win === true,
      kills: num(s.kills),
      deaths: num(s.deaths),
      assists: num(s.assists),
      cs: num(s.totalMinionsKilled) + num(s.neutralMinionsKilled),
      durationSec: num(g.gameDuration),
      gold: s.goldEarned === undefined ? undefined : num(s.goldEarned),
      damage:
        s.totalDamageDealtToChampions === undefined
          ? undefined
          : num(s.totalDamageDealtToChampions),
      vision: s.visionScore === undefined ? undefined : num(s.visionScore),
      items,
      createdAt: num(g.gameCreation),
      spells: [num(p.spell1Id), num(p.spell2Id)].filter((id) => id > 0),
      runes:
        num(s.perk0) > 0
          ? {
              keystoneId: num(s.perk0),
              primaryStyleId: num(s.perkPrimaryStyle),
              subStyleId: num(s.perkSubStyle),
            }
          : null,
    });
    if (parsed.success) out.push(parsed.data);
  }
  // Las más nuevas primero y SIEMPRE las últimas 20 (la LCU trata `endIndex` como inclusivo y puede devolver 21).
  return out.sort((a, b) => b.createdAt - a.createdAt).slice(0, PROFILE_MATCH_LIMIT);
}

/** `/lol-ranked/v1/current-ranked-stats` → colas con rango y mejor rango. */
export function parseRankedStats(raw: unknown): {
  queues: RankedQueue[];
  highest: ProfileData['highest'];
} {
  const r = (raw ?? {}) as {
    queues?: Array<Record<string, unknown>>;
    highestRankedEntry?: Record<string, unknown>;
  };
  const queues: RankedQueue[] = [];
  for (const q of r.queues ?? []) {
    const parsed = RankedQueue.safeParse({
      queueType: str(q.queueType),
      tier: str(q.tier),
      division: str(q.division, 'NA'),
      lp: num(q.leaguePoints),
      wins: num(q.wins),
      losses: num(q.losses),
      hotStreak: q.isHotStreak === true,
    });
    if (parsed.success && parsed.data.queueType) queues.push(parsed.data);
  }
  const h = r.highestRankedEntry;
  return {
    queues,
    highest: h && str(h.tier) ? { tier: str(h.tier), division: str(h.division, 'NA') } : null,
  };
}
