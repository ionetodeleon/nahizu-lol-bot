import { z } from 'zod';
import {
  Mastery,
  csPerMin,
  kdaOf,
  roleFromTimeline,
  summarize,
  type ProfileMatch as ProfileMatchT,
  type Reference,
  type RoleStats,
} from './profile';
import { count } from './plural';

const num = (v: unknown, d = 0): number => (typeof v === 'number' && Number.isFinite(v) ? v : d);
const str = (v: unknown, d = ''): string => (typeof v === 'string' ? v : d);
const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

// ───────── Detalle de una partida (rival de línea) y "Jugaste con"
export const DetailPlayer = z.object({
  participantId: z.number().int(),
  teamId: z.number().int(),
  championId: z.number().int(),
  role: z.string(),
  /** `Nombre#TAG` (o el nombre de invocador). Son jugadores de TUS partidas ya terminadas. */
  name: z.string(),
  puuid: z.string().optional(),
  kills: z.number().int(),
  deaths: z.number().int(),
  assists: z.number().int(),
  cs: z.number().int(),
  gold: z.number(),
  damage: z.number(),
  vision: z.number(),
  win: z.boolean(),
  level: z.number().int().default(0),
  items: z.array(z.number().int()).default([]),
});
export type DetailPlayer = z.infer<typeof DetailPlayer>;

export const MatchDetail = z.object({
  gameId: z.number(),
  me: DetailPlayer,
  /** El rival de tu mismo rol en el otro equipo (si el rol se conoce). */
  laneOpponent: DetailPlayer.nullable(),
  teammates: z.array(DetailPlayer),
  /** Los 10 jugadores (tu equipo primero). */
  players: z.array(DetailPlayer).default([]),
  teamKills: z.number().int(),
  enemyKills: z.number().int(),
});
export type MatchDetail = z.infer<typeof MatchDetail>;

export interface Who {
  puuid?: string | undefined;
  /** `Nombre#TAG`. */
  name?: string | undefined;
}

/** `/lol-match-history/v1/games/{id}` → detalle (10 jugadores). `null` si no se puede identificar al jugador. Nunca lanza. */
export function parseMatchDetail(raw: unknown, who: Who): MatchDetail | null {
  const g = (raw ?? {}) as {
    gameId?: number;
    participants?: Array<Record<string, unknown>>;
    participantIdentities?: Array<{ participantId?: number; player?: Record<string, unknown> }>;
  };
  if (!Array.isArray(g.participants) || typeof g.gameId !== 'number') return null;
  const ident = new Map(
    (g.participantIdentities ?? []).map((i) => [i.participantId, i.player ?? {}]),
  );
  const players: DetailPlayer[] = [];
  for (const p of g.participants) {
    const s = (p.stats ?? {}) as Record<string, unknown>;
    const pl = ident.get(num(p.participantId)) ?? {};
    const tag = str(pl.tagLine);
    const base = str(pl.gameName) || str(pl.summonerName);
    const parsed = DetailPlayer.safeParse({
      participantId: num(p.participantId),
      teamId: num(p.teamId),
      championId: num(p.championId),
      role: roleFromTimeline(p.timeline),
      name: base ? (tag ? `${base}#${tag}` : base) : 'Jugador',
      puuid: str(pl.puuid) || undefined,
      kills: num(s.kills),
      deaths: num(s.deaths),
      assists: num(s.assists),
      cs: num(s.totalMinionsKilled) + num(s.neutralMinionsKilled),
      gold: num(s.goldEarned),
      damage: num(s.totalDamageDealtToChampions),
      vision: num(s.visionScore),
      win: s.win === true,
      level: num(s.champLevel),
      items: [0, 1, 2, 3, 4, 5, 6].map((i) => num(s[`item${i}`])).filter((i) => i > 0),
    });
    if (parsed.success) players.push(parsed.data);
  }
  const norm = (x: string | undefined) => (x ?? '').toLowerCase();
  const me =
    players.find((p) => who.puuid && p.puuid === who.puuid) ??
    players.find((p) => who.name && norm(p.name) === norm(who.name));
  if (!me) return null;
  const mates = players.filter((p) => p.teamId === me.teamId && p !== me);
  const foes = players.filter((p) => p.teamId !== me.teamId);
  const sum = (l: DetailPlayer[]) => l.reduce((a, p) => a + p.kills, 0);
  return {
    gameId: g.gameId,
    me,
    laneOpponent: me.role ? (foes.find((p) => p.role === me.role) ?? null) : null,
    teammates: mates,
    players: [me, ...mates, ...foes],
    teamKills: sum(mates) + me.kills,
    enemyKills: sum(foes),
  };
}

export interface DuoRow {
  name: string;
  games: number;
  wins: number;
  winrate: number;
}

/** Con quién jugaste más: compañeros que se repiten en tus partidas (mínimo 2), de más a menos. */
export function duosFrom(details: readonly MatchDetail[], min = 2, limit = 5): DuoRow[] {
  const by = new Map<string, DuoRow>();
  for (const d of details)
    for (const t of d.teammates) {
      const key = t.puuid ?? t.name.toLowerCase();
      const row = by.get(key) ?? { name: t.name, games: 0, wins: 0, winrate: 0 };
      row.games++;
      if (d.me.win) row.wins++;
      by.set(key, row);
    }
  return [...by.values()]
    .filter((r) => r.games >= min)
    .map((r) => ({ ...r, winrate: r.wins / r.games }))
    .sort((a, b) => b.games - a.games || b.winrate - a.winrate)
    .slice(0, limit);
}

// ───────── Maestrías
/** `/lol-champion-mastery/v1/local-player/champion-mastery` → las mejores maestrías (por puntos). */
export function parseMastery(raw: unknown, limit = 5): Mastery[] {
  const list = Array.isArray(raw) ? (raw as Array<Record<string, unknown>>) : [];
  const out: Mastery[] = [];
  for (const m of list) {
    const parsed = Mastery.safeParse({
      championId: num(m.championId),
      level: num(m.championLevel),
      points: num(m.championPoints),
      lastPlayed: typeof m.lastPlayTime === 'number' ? m.lastPlayTime : undefined,
    });
    if (parsed.success && parsed.data.championId > 0 && parsed.data.points > 0)
      out.push(parsed.data);
  }
  return out.sort((a, b) => b.points - a.points).slice(0, limit);
}

// ───────── Referencia REAL por liga (de la meta recolectada)
/** Totales de la meta por liga y rol (la app los recibe publicados junto con la meta). */
export const BenchRow = z.object({
  tier: z.string(),
  role: z.string(),
  games: z.number().int(),
  wins: z.number().int(),
  kills: z.number().int(),
  deaths: z.number().int(),
  assists: z.number().int(),
  cs: z.number().int(),
  vision: z.number().int(),
  durationSec: z.number().int(),
});
export type BenchRow = z.infer<typeof BenchRow>;

/** Muestra mínima (partidas) de la liga para que su referencia reemplace a la aproximada. */
export const MIN_BENCH_GAMES = 300;
const MIN_ROLE_GAMES = 30;

const statsOf = (rows: readonly BenchRow[]): RoleStats => {
  const g = rows.reduce((a, r) => a + r.games, 0);
  const sum = (f: (r: BenchRow) => number) => rows.reduce((a, r) => a + f(r), 0);
  const mins = sum((r) => r.durationSec) / 60;
  return {
    games: g,
    csPerMin: mins > 0 ? sum((r) => r.cs) / mins : 0,
    visionPerMin: mins > 0 ? sum((r) => r.vision) / mins : 0,
    deathsPerMin: mins > 0 ? sum((r) => r.deaths) / mins : 0,
    kda:
      (sum((r) => r.kills) + sum((r) => r.assists)) /
      Math.max(
        1,
        sum((r) => r.deaths),
      ),
    winrate: g > 0 ? sum((r) => r.wins) / g : 0.5,
  };
};

/**
 * Referencia de la liga del jugador a partir de la meta: por rol, y una mezcla según los roles que juega. `null` si no hay muestra suficiente de esa
 * liga (menos de `MIN_BENCH_GAMES` partidas) — en ese caso se usa la referencia aproximada.
 */
export function benchReference(
  rows: readonly BenchRow[],
  tier: string,
  roleShares: ReadonlyArray<{ role: string; share: number }>,
  tierLabel: string,
): Reference | null {
  const mine = rows.filter((r) => r.tier.toUpperCase() === tier.toUpperCase());
  const total = mine.reduce((a, r) => a + r.games, 0);
  if (total < MIN_BENCH_GAMES) return null;
  const perRole: Record<string, RoleStats> = {};
  for (const role of new Set(mine.map((r) => r.role)))
    perRole[role] = statsOf(mine.filter((r) => r.role === role));
  // Mezcla: los roles del jugador con muestra propia, ponderados por cuánto los juega.
  const usable = roleShares.filter((r) => (perRole[r.role]?.games ?? 0) >= MIN_ROLE_GAMES);
  const wsum = usable.reduce((a, r) => a + r.share, 0);
  const mixOf = (f: (s: RoleStats) => number) =>
    wsum > 0
      ? usable.reduce((a, r) => a + f(perRole[r.role]!) * (r.share / wsum), 0)
      : f(statsOf(mine));
  return {
    label: tierLabel,
    source: 'liga',
    tier,
    n: total,
    perRole,
    mix: {
      games: total,
      csPerMin: mixOf((s) => s.csPerMin),
      visionPerMin: mixOf((s) => s.visionPerMin),
      deathsPerMin: mixOf((s) => s.deathsPerMin),
      kda: mixOf((s) => s.kda),
      winrate: mixOf((s) => s.winrate),
    },
  };
}

/** Referencia aproximada (constantes por rol): lo que se usa mientras la liga no tenga muestra. */
export function approxReference(
  roleBench: Record<string, { csPerMin: number; visionPerMin: number }>,
  roleShares: ReadonlyArray<{ role: string; share: number }>,
): Reference {
  const perRole: Record<string, RoleStats> = {};
  for (const [role, b] of Object.entries(roleBench))
    perRole[role] = {
      games: 0,
      csPerMin: b.csPerMin,
      visionPerMin: b.visionPerMin,
      deathsPerMin: 0.2,
      kda: 2.5,
      winrate: 0.5,
    };
  const w = roleShares.length ? roleShares : [{ role: '', share: 1 }];
  const wsum = w.reduce((a, r) => a + r.share, 0) || 1;
  const mixOf = (f: (s: RoleStats) => number) =>
    w.reduce(
      (a, r) =>
        a +
        f(
          perRole[r.role] ??
            perRole[''] ?? {
              games: 0,
              csPerMin: 6,
              visionPerMin: 0.8,
              deathsPerMin: 0.2,
              kda: 2.5,
              winrate: 0.5,
            },
        ) *
          (r.share / wsum),
      0,
    );
  return {
    label: 'referencia aproximada por rol',
    source: 'aprox',
    tier: null,
    n: 0,
    perRole,
    mix: {
      games: 0,
      csPerMin: mixOf((s) => s.csPerMin),
      visionPerMin: mixOf((s) => s.visionPerMin),
      deathsPerMin: 0.2,
      kda: 2.5,
      winrate: 0.5,
    },
  };
}

/** Los 5 ejes del radar (0–100) de una referencia: la partida "típica" de la liga. */
export function referenceAxes(r: Reference): number[] {
  return [
    clamp(r.mix.kda / 5, 0, 1) * 100,
    80, // farmeo: por definición, la referencia es el 100 % de sí misma (80 en el eje)
    clamp(1 - r.mix.deathsPerMin / 0.4, 0, 1) * 100,
    (1 / 1.5) * 100,
    r.mix.winrate * 100,
  ].map(Math.round);
}

/** Radar del jugador (0–100 por eje) contra una referencia (real o aproximada). */
export function radarAgainst(
  matches: readonly ProfileMatchT[],
  ref: Reference,
): { you: number[]; reference: number[] } {
  if (matches.length === 0) return { you: [0, 0, 0, 0, 0], reference: referenceAxes(ref) };
  const mean = (f: (m: ProfileMatchT) => number) =>
    matches.reduce((a, m) => a + f(m), 0) / matches.length;
  const roleRef = (m: ProfileMatchT) => ref.perRole[m.role] ?? ref.perRole[''] ?? ref.mix;
  const kda = clamp(mean(kdaOf) / 5, 0, 1) * 100;
  const farm =
    clamp(
      mean((m) => csPerMin(m) / Math.max(0.1, roleRef(m).csPerMin)),
      0,
      1.25,
    ) * 80;
  const dpm = mean((m) => (m.durationSec > 0 ? m.deaths / (m.durationSec / 60) : 0));
  const surv = clamp(1 - dpm / 0.4, 0, 1) * 100;
  const vis =
    clamp(
      mean((m) =>
        m.vision !== undefined && m.durationSec > 0
          ? m.vision / (m.durationSec / 60) / Math.max(0.1, roleRef(m).visionPerMin) / 1.5
          : 0.5,
      ),
      0,
      1,
    ) * 100;
  const win = (matches.filter((m) => m.win).length / matches.length) * 100;
  return { you: [kda, farm, surv, vis, win].map(Math.round), reference: referenceAxes(ref) };
}

// ───────── Foco para la próxima
export interface FocusTip {
  id: 'deaths' | 'farm' | 'vision' | 'kda' | 'streak' | 'ok';
  title: string;
  detail: string;
}

/**
 * Hasta 3 cosas concretas en las que enfocarse, ordenadas por cuánto te alejás de la referencia (la de tu liga si hay muestra). Reglas simples y
 * explicables, con los números a la vista; no usa IA.
 */
export function focusTips(matches: readonly ProfileMatchT[], ref: Reference): FocusTip[] {
  if (matches.length < 5) return [];
  const s = summarize(matches);
  const gaps: Array<{ gap: number; tip: FocusTip }> = [];
  const where = ref.source === 'liga' ? `tu liga (${ref.label})` : 'la referencia';
  const dpm =
    matches.reduce((a, m) => a + m.deaths, 0) /
    Math.max(
      1,
      matches.reduce((a, m) => a + m.durationSec / 60, 0),
    );
  const refDpm = Math.max(0.05, ref.mix.deathsPerMin);
  if (dpm > refDpm * 1.15)
    gaps.push({
      gap: dpm / refDpm - 1,
      tip: {
        id: 'deaths',
        title: 'Morir menos',
        detail: `Morís ${count(Math.round(s.deaths * 10) / 10, 'vez', 'veces', s.deaths.toFixed(1))} por partida (${dpm.toFixed(2)} por minuto) y ${where} ${refDpm.toFixed(2)}. Antes de pelear, mirá si tenés visión y a dónde está el jungla enemigo; no cambies vida por un solo súbdito.`,
      },
    });
  const role =
    [...new Set(matches.map((m) => m.role))].sort(
      (a, b) =>
        matches.filter((m) => m.role === b).length - matches.filter((m) => m.role === a).length,
    )[0] ?? '';
  const mainMatches = matches.filter((m) => m.role === role);
  if (role !== 'utility' && mainMatches.length >= 3) {
    const mine =
      mainMatches.reduce((a, m) => a + m.cs, 0) /
      Math.max(
        1,
        mainMatches.reduce((a, m) => a + m.durationSec / 60, 0),
      );
    const refCs = (ref.perRole[role] ?? ref.mix).csPerMin;
    if (refCs > 0 && mine < refCs * 0.92)
      gaps.push({
        gap: 1 - mine / refCs,
        tip: {
          id: 'farm',
          title: 'Farmear más',
          detail: `En tu rol más jugado sacás ${mine.toFixed(1)} CS por minuto y ${where} ${refCs.toFixed(1)}. Ir por el súbdito de cañón y no dejar oleadas sin cobrar suma oro todos los minutos.`,
        },
      });
  }
  const withVision = matches.filter((m) => m.vision !== undefined);
  if (withVision.length >= 5) {
    const vpm =
      withVision.reduce((a, m) => a + (m.vision ?? 0), 0) /
      Math.max(
        1,
        withVision.reduce((a, m) => a + m.durationSec / 60, 0),
      );
    const refV = ref.mix.visionPerMin;
    if (refV > 0 && vpm < refV * 0.8)
      gaps.push({
        gap: 1 - vpm / refV,
        tip: {
          id: 'vision',
          title: 'Poner más visión',
          detail: `Tu visión es ${vpm.toFixed(1)} por minuto y ${where} ${refV.toFixed(1)}. Comprá un centinela de control en cada vuelta a la base.`,
        },
      });
  }
  if (s.kda < ref.mix.kda * 0.85)
    gaps.push({
      gap: 1 - s.kda / Math.max(0.1, ref.mix.kda),
      tip: {
        id: 'kda',
        title: 'Cuidar el KDA',
        detail: `Tu KDA es ${s.kda.toFixed(2)} y ${where} ${ref.mix.kda.toFixed(2)}. Entrá a las peleas con tu equipo y salí cuando se rompe la ventaja numérica.`,
      },
    });
  if (s.streak <= -3)
    gaps.push({
      gap: 0.2,
      tip: {
        id: 'streak',
        title: 'Cortar la racha',
        detail: `Llevás ${count(Math.abs(s.streak), 'derrota seguida', 'derrotas seguidas')}: un descanso corto o jugar un rol que domines ayuda a cortarla.`,
      },
    });
  const tips = gaps
    .sort((a, b) => b.gap - a.gap)
    .slice(0, 3)
    .map((g) => g.tip);
  return tips.length > 0
    ? tips
    : [
        {
          id: 'ok',
          title: 'Mantené el nivel',
          detail: `En las últimas ${count(matches.length, 'partida', 'partidas')} estás al nivel de ${where} o mejor: seguí con lo que venís haciendo y fijate en los campeones con peor winrate.`,
        },
      ];
}
