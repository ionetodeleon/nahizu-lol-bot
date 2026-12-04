import { absoluteLp, type LpPoint, type ProfileMatch } from './profile';
import { count } from './plural';

/** Reglas del anti-tilt (configurables en Configuración). */
export interface TiltRules {
  /** Derrotas seguidas que disparan el aviso. */
  losses: number;
  /** Horas jugando seguido que disparan el aviso. */
  hours: number;
}
export const DEFAULT_TILT: TiltRules = { losses: 3, hours: 3 };

/** Colas de ranked: solo/duo y flex. */
const RANKED = new Set([420, 440]);
/** Si pasan más de 45 minutos entre el final de una partida y el comienzo de la siguiente, empieza otra sesión. */
const SESSION_GAP_MS = 45 * 60_000;

export type TiltReason = 'streak' | 'four_of_five' | 'long';

export interface TiltAdvice {
  /** Hay motivo para sugerir una pausa. */
  show: boolean;
  reason: TiltReason | null;
  wins: number;
  losses: number;
  /** PL de hoy (solo/duo) si se conocen. */
  lpDelta: number | null;
  /** «Hoy: 2V 4D, −45 PL». */
  summary: string;
  /** «Ya van 3 seguidas. ¿Cortás 20 minutos?» — tranquilo, sin moralina. */
  suggestion: string;
  /** Horas de la sesión actual (para mostrar). */
  sessionHours: number;
}

const startOfDay = (ts: number) => {
  const d = new Date(ts);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
};
const signed = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `−${Math.abs(n)}` : '0');

/** PL ganados o perdidos hoy en solo/duo: el último punto contra el último anterior a hoy (o el primero de hoy). */
export function lpToday(points: readonly LpPoint[], now: number): number | null {
  const day = startOfDay(now);
  const abs = (p: LpPoint) => absoluteLp(p.tier, p.division, p.lp);
  const sorted = [...points].sort((a, b) => a.at - b.at);
  const today = sorted.filter((p) => p.at >= day);
  if (today.length === 0) return null;
  const before = sorted.filter((p) => p.at < day).at(-1);
  const base = before ?? today[0]!;
  return abs(today.at(-1)!) - abs(base);
}

/**
 * Avisa cuándo conviene cortar de jugar ranked. Reglas: (1) N derrotas seguidas (3 por defecto), (2) 4 derrotas de las últimas 5, o (3) más de N horas
 * jugando seguido (3 por defecto; una pausa de más de 45 minutos reinicia la sesión). Se cuenta solo ranked. Nunca habla de «tilt»: es un dato y una pregunta.
 */
export function tiltAdvice(
  matches: readonly Pick<ProfileMatch, 'createdAt' | 'durationSec' | 'win' | 'queueId'>[],
  now: number,
  o: { rules?: Partial<TiltRules>; lp?: readonly LpPoint[] } = {},
): TiltAdvice {
  const rules = { ...DEFAULT_TILT, ...o.rules };
  const day = startOfDay(now);
  const today = matches
    .filter((m) => RANKED.has(m.queueId) && m.createdAt >= day)
    .sort((a, b) => b.createdAt - a.createdAt); // más nueva primero
  const wins = today.filter((m) => m.win).length;
  const losses = today.length - wins;

  let streak = 0;
  for (const m of today) {
    if (m.win) break;
    streak++;
  }
  const lastFive = today.slice(0, 5);
  const fourOfFive = lastFive.length === 5 && lastFive.filter((m) => !m.win).length >= 4;

  // Sesión actual: hacia atrás mientras la pausa entre partidas sea corta.
  let sessionStart = today[0]?.createdAt ?? now;
  for (let i = 0; i < today.length - 1; i++) {
    const newer = today[i]!;
    const older = today[i + 1]!;
    const olderEnd = older.createdAt + older.durationSec * 1000;
    if (newer.createdAt - olderEnd > SESSION_GAP_MS) break;
    sessionStart = older.createdAt;
  }
  const lastEnd = today[0] ? today[0].createdAt + today[0].durationSec * 1000 : now;
  const sessionHours =
    today.length > 0
      ? Math.max(
          0,
          (Math.max(lastEnd, now > lastEnd + SESSION_GAP_MS ? lastEnd : now) - sessionStart) /
            3_600_000,
        )
      : 0;

  let reason: TiltReason | null = null;
  if (streak >= rules.losses) reason = 'streak';
  else if (fourOfFive) reason = 'four_of_five';
  else if (sessionHours > rules.hours) reason = 'long';

  const lp = o.lp ? lpToday(o.lp, now) : null;
  const summary = `Hoy: ${wins}V ${losses}D${lp !== null ? `, ${signed(Math.round(lp))} PL` : ''}`;
  const hours = Math.floor(sessionHours * 10) / 10;
  const suggestion =
    reason === 'streak'
      ? `${streak === 1 ? 'Ya va' : 'Ya van'} ${count(streak, 'derrota seguida', 'derrotas seguidas')}. ¿Cortás 20 minutos?`
      : reason === 'four_of_five'
        ? 'Perdiste 4 de las últimas 5. ¿Tomás un descanso corto?'
        : reason === 'long'
          ? `Venís jugando hace ${hours.toLocaleString('es-AR')} h. ¿Una pausa para estirar y tomar agua?`
          : '';
  return {
    show: reason !== null,
    reason,
    wins,
    losses,
    lpDelta: lp,
    summary,
    suggestion,
    sessionHours: hours,
  };
}
