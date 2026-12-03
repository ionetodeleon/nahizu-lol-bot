import { z } from 'zod';
import { currentStreak, type ScoutedPlayer } from './scouting';
import { count } from './plural';

/** Umbrales de los insights (a un solo lugar para ajustarlos). */
export const INSIGHT_THRESHOLDS = {
  /** Autofill: jugó menos de esta parte de sus últimas partidas en la posición de hoy… */
  autofillShare: 0.2,
  /** …con al menos estas partidas de muestra. */
  autofillMinGames: 6,
  /** Racha de derrotas que se comenta. */
  lossStreak: 5,
  /** Racha de victorias que se comenta (de un rival). */
  winStreak: 4,
  /** Máximo de insights por equipo. */
  perSide: 4,
} as const;

export const Insight = z.object({
  side: z.enum(['ally', 'enemy']),
  kind: z.enum(['otp', 'first_time', 'autofill', 'loss_streak', 'win_streak', 'smurf']),
  /** El jugador al que se refiere (su Riot ID). */
  player: z.string(),
  /** `good` = a favor tuyo, `watch` = ojo, `info` = dato. */
  tone: z.enum(['good', 'watch', 'info']),
  text: z.string(),
});
export type Insight = z.infer<typeof Insight>;

const ROLE_ES: Record<string, string> = {
  top: 'top',
  jungle: 'jungla',
  middle: 'mid',
  bottom: 'ADC',
  utility: 'soporte',
};
const KEY: Record<string, string> = {
  top: 'TOP',
  jungle: 'JUNGLE',
  middle: 'MIDDLE',
  bottom: 'BOTTOM',
  utility: 'UTILITY',
};

/** «Tu jungla» / «El mid enemigo» (con el género correcto). */
function who(p: ScoutedPlayer): string {
  const role = ROLE_ES[p.position];
  if (!role)
    return p.side === 'ally'
      ? `${p.name.split('#')[0]} (aliado)`
      : `${p.name.split('#')[0]} (rival)`;
  if (p.side === 'ally') return `Tu ${role}`;
  return role === 'jungla' ? 'La jungla enemiga' : `El ${role} enemigo`;
}

/**
 * Lo que vale la pena saber de los jugadores de la partida, con reglas explícitas y sin juicios: OTP, primera vez con el campeón, fuera de su
 * posición (autofill probable), rachas y smurf. Máximo 4 por equipo; primero lo que más cambia la partida.
 * Solo se dicen datos que respaldan los números del scouting; sin datos no hay insight.
 */
export function lobbyInsights(players: readonly ScoutedPlayer[]): Insight[] {
  const T = INSIGHT_THRESHOLDS;
  const out: Insight[] = [];
  for (const p of players) {
    const subject = who(p);
    const champ = p.championName;
    const tags = new Set(p.tags.map((t) => t.id));
    const detail = (id: string) => p.tags.find((t) => t.id === id)?.detail ?? '';
    const enemy = p.side === 'enemy';
    const push = (kind: Insight['kind'], tone: Insight['tone'], text: string) =>
      out.push({ side: p.side, kind, player: p.name, tone, text });

    if (tags.has('smurf'))
      push('smurf', enemy ? 'watch' : 'info', `${subject} podría ser smurf: ${detail('smurf')}.`);
    if (tags.has('otp'))
      push('otp', enemy ? 'watch' : 'good', `${subject} es OTP de ${champ} (${detail('otp')}).`);
    const total = Object.values(p.recent?.roles ?? {}).reduce((a, b) => a + b, 0);
    const mine = p.recent?.roles?.[KEY[p.position] ?? ''] ?? 0;
    if (p.position && total >= T.autofillMinGames && mine / total < T.autofillShare)
      push(
        'autofill',
        enemy ? 'good' : 'watch',
        `${subject} está fuera de su posición habitual (${mine} de sus últimas ${count(total, 'partida', 'partidas')} ahí): probable autofill.`,
      );
    const streak = p.recent ? currentStreak(p.recent.results) : 0;
    if (-streak >= T.lossStreak)
      push(
        'loss_streak',
        enemy ? 'good' : 'info',
        `${subject} viene con ${count(-streak, 'derrota seguida', 'derrotas seguidas')}.`,
      );
    if (enemy && streak >= T.winStreak)
      push(
        'win_streak',
        'watch',
        `${subject} viene con ${count(streak, 'victoria seguida', 'victorias seguidas')}.`,
      );
    if (tags.has('first_time'))
      push(
        'first_time',
        enemy ? 'good' : 'info',
        `${subject} juega ${champ} por primera vez (${detail('first_time')}).`,
      );
  }
  const weight: Record<Insight['kind'], number> = {
    smurf: 0,
    otp: 1,
    autofill: 2,
    win_streak: 3,
    loss_streak: 4,
    first_time: 5,
  };
  const keep = (side: Insight['side']) =>
    out
      .filter((i) => i.side === side)
      .sort((a, b) => weight[a.kind] - weight[b.kind])
      .slice(0, T.perSide);
  return [...keep('ally'), ...keep('enemy')];
}

/** Resumen de 2 líneas para la pantalla de carga (el insight más importante de cada equipo). */
export function insightSummary(insights: readonly Insight[]): string[] {
  const first = (side: Insight['side']) => insights.find((i) => i.side === side)?.text;
  return [first('ally'), first('enemy')].filter((t): t is string => !!t);
}
