import { z } from 'zod';
import { count } from './plural';

/** Etiquetas de scouting: lo que se dice de un jugador visible a partir de datos públicos de la API de Riot. */
export const ScoutTagId = z.enum(['otp', 'first_time', 'win_streak', 'loss_streak', 'smurf']);
export type ScoutTagId = z.infer<typeof ScoutTagId>;

export const ScoutTag = z.object({
  id: ScoutTagId,
  label: z.string(),
  /** Frase corta con el dato que la respalda ("7 de sus últimas 10 partidas con Yone"). */
  detail: z.string(),
});
export type ScoutTag = z.infer<typeof ScoutTag>;

export const ScoutRank = z.object({
  tier: z.string(),
  division: z.string(),
  leaguePoints: z.number(),
  wins: z.number().int(),
  losses: z.number().int(),
  hotStreak: z.boolean().default(false),
});
export type ScoutRank = z.infer<typeof ScoutRank>;

export const ScoutMastery = z.object({
  points: z.number(),
  level: z.number().int(),
  /** Puesto del campeón actual entre los 5 más jugados del jugador (1 = el que más juega); `null` si no está. */
  topRank: z.number().int().nullable(),
});
export type ScoutMastery = z.infer<typeof ScoutMastery>;

export const ScoutRecent = z.object({
  games: z.number().int(),
  wins: z.number().int(),
  /** Cuántas de esas partidas fueron con el campeón de ahora. */
  onChampion: z.number().int(),
  /** Resultados, la más reciente primero. */
  results: z.array(z.boolean()),
  /** Cuántas partidas recientes jugó en cada posición (`TOP`, `JUNGLE`, `MIDDLE`, `BOTTOM`, `UTILITY`): para detectar autofill. */
  roles: z.record(z.string(), z.number().int()).default({}),
});
export type ScoutRecent = z.infer<typeof ScoutRecent>;

export const ScoutedPlayer = z.object({
  /** Riot ID visible en la partida (`Nombre#TAG`). */
  name: z.string(),
  /** Aliado o rival. */
  side: z.enum(['ally', 'enemy']).default('enemy'),
  /** Posición en esta partida (`top`, `jungle`, `middle`, `bottom`, `utility`; vacío si no se sabe). */
  position: z.string().default(''),
  championId: z.number().int().nullable(),
  championName: z.string(),
  /** `pending`: todavía sin datos · `partial`: rango y maestría · `done`: también partidas recientes · `error`: no se pudo. */
  status: z.enum(['pending', 'partial', 'done', 'error']),
  error: z.string().nullable().default(null),
  rank: ScoutRank.nullable().default(null),
  mastery: ScoutMastery.nullable().default(null),
  recent: ScoutRecent.nullable().default(null),
  tags: z.array(ScoutTag).default([]),
});
export type ScoutedPlayer = z.infer<typeof ScoutedPlayer>;

export const TIER_LABEL: Record<string, string> = {
  IRON: 'Hierro',
  BRONZE: 'Bronce',
  SILVER: 'Plata',
  GOLD: 'Oro',
  PLATINUM: 'Platino',
  EMERALD: 'Esmeralda',
  DIAMOND: 'Diamante',
  MASTER: 'Maestro',
  GRANDMASTER: 'Gran Maestro',
  CHALLENGER: 'Retador',
};
const APEX = new Set(['MASTER', 'GRANDMASTER', 'CHALLENGER']);

/** "Oro II · 54 PL" (los rangos altos no llevan división). */
export function rankLabel(r: ScoutRank): string {
  const tier = TIER_LABEL[r.tier] ?? r.tier;
  return `${tier}${APEX.has(r.tier) ? '' : ` ${r.division}`} · ${Math.round(r.leaguePoints)} PL`;
}

export const winrateOf = (r: { wins: number; losses: number }): number | null =>
  r.wins + r.losses > 0 ? r.wins / (r.wins + r.losses) : null;

/** Umbrales de las etiquetas (a un solo lugar para ajustarlos con la experiencia). */
export const SCOUT_THRESHOLDS = {
  otpRecentShare: 0.6,
  otpMinGames: 6,
  otpMasteryRatio: 2,
  otpMasteryMin: 100_000,
  firstTimePoints: 3_000,
  winStreak: 3,
  lossStreak: 4,
  smurfMaxGames: 60,
  smurfMinGames: 15,
  smurfWinrate: 0.62,
} as const;

export interface ScoutFacts {
  championName: string;
  rank: ScoutRank | null;
  mastery: ScoutMastery | null;
  /** Puntos del 2.º campeón más jugado (para decidir si el principal es un "especialista"). */
  secondTopPoints?: number | undefined;
  recent: ScoutRecent | null;
  /** `true` si se pudo consultar la maestría (sin dato = nunca jugó ese campeón). */
  masteryKnown: boolean;
}

/** Racha actual: cuántas partidas seguidas ganó (+) o perdió (−) desde la más reciente. */
export function currentStreak(results: readonly boolean[]): number {
  if (results.length === 0) return 0;
  const first = results[0]!;
  let n = 0;
  for (const r of results) {
    if (r !== first) break;
    n++;
  }
  return first ? n : -n;
}

/** Etiquetas de un jugador. Solo se dice lo que los datos respaldan: sin datos no hay etiqueta. */
export function scoutTags(f: ScoutFacts): ScoutTag[] {
  const T = SCOUT_THRESHOLDS;
  const tags: ScoutTag[] = [];
  const champ = f.championName;

  // OTP: casi todas sus partidas recientes con este campeón, o es su campeón principal por mucha diferencia.
  if (
    f.recent &&
    f.recent.games >= T.otpMinGames &&
    f.recent.onChampion / f.recent.games >= T.otpRecentShare
  ) {
    tags.push({
      id: 'otp',
      label: 'OTP',
      detail: `${f.recent.onChampion} de sus últimas ${count(f.recent.games, 'partida', 'partidas')} fueron con ${champ}`,
    });
  } else if (
    f.mastery?.topRank === 1 &&
    f.mastery.points >= T.otpMasteryMin &&
    f.secondTopPoints !== undefined &&
    f.mastery.points >= T.otpMasteryRatio * f.secondTopPoints
  ) {
    tags.push({
      id: 'otp',
      label: 'OTP',
      detail: `${champ} es su campeón principal: ${Math.round(f.mastery.points / 1000)}k puntos de maestría`,
    });
  }

  // Primera vez: casi sin maestría y ninguna partida reciente con el campeón.
  if (
    f.masteryKnown &&
    (f.mastery?.points ?? 0) < T.firstTimePoints &&
    (f.recent?.onChampion ?? 0) === 0
  ) {
    tags.push({
      id: 'first_time',
      label: 'Primera vez',
      detail: `${f.mastery ? count(Math.round(f.mastery.points), 'punto', 'puntos') : 'sin maestría'} con ${champ}`,
    });
  }

  // Racha: la de la liga (hotStreak) o la de sus últimas partidas.
  const streak = f.recent ? currentStreak(f.recent.results) : 0;
  if (streak >= T.winStreak || (f.rank?.hotStreak && streak >= 0)) {
    tags.push({
      id: 'win_streak',
      label: 'En racha',
      detail:
        streak >= T.winStreak
          ? count(streak, 'victoria seguida', 'victorias seguidas')
          : 'racha de victorias en su liga',
    });
  } else if (-streak >= T.lossStreak) {
    tags.push({
      id: 'loss_streak',
      label: 'Racha de derrotas',
      detail: count(-streak, 'derrota seguida', 'derrotas seguidas'),
    });
  }

  // Smurf probable: pocas partidas clasificatorias y un winrate muy alto.
  if (f.rank) {
    const games = f.rank.wins + f.rank.losses;
    const wr = winrateOf(f.rank);
    if (games >= T.smurfMinGames && games <= T.smurfMaxGames && wr !== null && wr >= T.smurfWinrate)
      tags.push({
        id: 'smurf',
        label: 'Smurf probable',
        detail: `${Math.round(wr * 100)}% de victorias en solo ${count(games, 'partida', 'partidas')} clasificatorias`,
      });
  }
  return tags;
}

/** Solo los jugadores con nombre visible (`Nombre#TAG`) y que no sean bots se pueden consultar: nunca se des-anonimiza a nadie. */
export function isScoutable(p: { name: string; isBot: boolean }): boolean {
  return !p.isBot && /.+#.+/.test(p.name);
}

export function splitRiotId(name: string): { gameName: string; tagLine: string } | null {
  // La Live API a veces trae marcas invisibles (bidi, ancho cero, NBSP) o la tilde descompuesta: sin esto Riot contesta 404 aunque la cuenta exista.
  const clean = name
    .normalize('NFC')
    .replace(/[\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g, '')
    .replace(/\u00A0/g, ' ')
    .trim();
  const i = clean.lastIndexOf('#');
  if (i <= 0 || i === clean.length - 1) return null;
  const gameName = clean.slice(0, i).trim();
  const tagLine = clean.slice(i + 1).trim();
  if (!gameName || !tagLine) return null;
  return { gameName, tagLine };
}
