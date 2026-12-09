import { badges, performanceScore, type Badge, type ProfileMatch } from './profile';
import type { PostGameAnalysis } from './postgame';

export interface CardModel {
  win: boolean | null;
  title: string;
  championName: string;
  role: string;
  kda: string;
  kdaRatio: string;
  /** Puntaje 0–10. */
  score: number;
  stats: Array<{ label: string; value: string }>;
  badges: string[];
  itemIds: number[];
  /** Riot ID (solo si el usuario eligió mostrarlo). */
  name: string | null;
}

const ROLE_ES: Record<string, string> = {
  top: 'Superior',
  jungle: 'Jungla',
  middle: 'Central',
  bottom: 'Inferior',
  utility: 'Soporte',
};
const MULTIKILL: Record<number, string> = {
  2: 'Doble asesinato',
  3: 'Triple asesinato',
  4: 'Cuádruple asesinato',
  5: 'Pentakill',
};

/** Una partida del análisis como la «partida de perfil» que entienden el puntaje y las insignias. */
export function asProfileMatch(a: PostGameAnalysis): ProfileMatch {
  const minutes = Math.max(1, a.durationSec / 60);
  return {
    gameId: 0,
    championId: 0,
    queueId: 420,
    role: a.role.toLowerCase(),
    win: a.win === true,
    kills: a.kda.kills,
    deaths: a.kda.deaths,
    assists: a.kda.assists,
    cs: Math.round((a.metrics.csPerMin ?? 0) * minutes),
    durationSec: a.durationSec,
    items: [],
    spells: [],
    runes: null,
    createdAt: 0,
  };
}

/**
 * Lo que va en la tarjeta de fin de partida: resultado, KDA, CS/min, duración, puntaje 0–10 (el mismo del perfil), insignias (las del perfil, más
 * las rachas de asesinatos de la Live API y «Partidón» con puntaje ≥ 8,5) y la build final. El Riot ID solo se incluye si se pide.
 */
export function cardModel(
  a: PostGameAnalysis,
  o: { showName?: boolean; name?: string | null } = {},
): CardModel {
  const m = asProfileMatch(a);
  const score = performanceScore(m);
  const labels: string[] = [];
  if (a.multikill >= 2) labels.push(MULTIKILL[Math.min(5, a.multikill)]!);
  for (const b of badges(m) as Badge[]) if (b.id !== 'feeder') labels.push(b.label);
  if (score >= 8.5) labels.push('Partidón');
  const mins = Math.floor(a.durationSec / 60);
  const secs = String(Math.floor(a.durationSec % 60)).padStart(2, '0');
  const ratio = (a.kda.kills + a.kda.assists) / Math.max(1, a.kda.deaths);
  return {
    win: a.win,
    title: a.win === null ? 'Partida terminada' : a.win ? 'VICTORIA' : 'DERROTA',
    championName: a.championName,
    role: ROLE_ES[a.role.toLowerCase()] ?? '',
    kda: `${a.kda.kills} / ${a.kda.deaths} / ${a.kda.assists}`,
    kdaRatio: `${(Math.round(ratio * 10) / 10).toLocaleString('es-AR')} KDA`,
    score,
    stats: [
      { label: 'CS/min', value: a.metrics.csPerMin === null ? '—' : String(a.metrics.csPerMin) },
      { label: 'Duración', value: `${mins}:${secs}` },
    ],
    badges: [...new Set(labels)].slice(0, 4),
    itemIds: a.built.slice(0, 6),
    name: o.showName && o.name ? o.name : null,
  };
}
