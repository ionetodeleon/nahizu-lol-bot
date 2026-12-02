import { z } from 'zod';

export const SkillKey = z.enum(['Q', 'W', 'E', 'R']);
export type SkillKey = z.infer<typeof SkillKey>;

/** Qué habilidad subir ahora: aviso de la tarjeta principal. */
export const SkillHint = z.object({
  /** Puntos de habilidad sin gastar. */
  unspent: z.number().int().min(1),
  /** La que conviene subir primero. */
  skill: SkillKey,
  /** Una línea: por qué ("R disponible desde el nivel 6", "orden de la meta: Q > E > W"). */
  reason: z.string(),
  /** Muestra de la meta detrás del orden (0 = regla fija, como la R). */
  games: z.number().int().default(0),
  /** Prioridad de maxeo de la meta (Q > E > W). */
  order: z.array(SkillKey).default([]),
});
export type SkillHint = z.infer<typeof SkillHint>;

/** Campeones cuyas habilidades cambian de forma o se suben distinto: sin un orden fiable no se recomienda nada. */
export const NO_SKILL_ADVICE = new Set(['Jayce', 'Elise', 'Nidalee', 'Udyr', 'Kled', 'Gnar']);

/** Rangos máximos que permite el nivel: la R en 6/11/16 y el resto, como mucho ceil(nivel/2) (tope 5). */
export const maxRank = (skill: SkillKey, level: number): number =>
  skill === 'R'
    ? level >= 16
      ? 3
      : level >= 11
        ? 2
        : level >= 6
          ? 1
          : 0
    : Math.min(5, Math.ceil(level / 2));

export interface SkillInput {
  level: number;
  /** Rango actual de cada habilidad (`abilities.Q.abilityLevel` de la Live API). */
  ranks: Partial<Record<SkillKey, number>>;
  /** Prioridad de maxeo de la meta ("Q>E>W" → ['Q','E','W']). Vacío = sin orden fiable. */
  order: readonly SkillKey[];
  /** Primeros 3 niveles de la meta ("QEW"). */
  start?: readonly SkillKey[];
  games?: number;
  championName?: string;
}

/**
 * Qué habilidad subir con los puntos sin gastar. Reglas: (1) la R apenas se puede (6/11/16); (2) en los 3 primeros niveles, el inicio de la meta;
 * (3) después, la primera de la prioridad que no esté al tope ni pase el máximo del nivel. Si el jugador se desvió, se sigue desde donde está.
 * Sin rangos conocidos, sin orden fiable o con un campeón especial: `null` (no se inventa nada).
 */
export function skillAdvice(i: SkillInput): SkillHint | null {
  if (i.championName && NO_SKILL_ADVICE.has(i.championName)) return null;
  if (i.order.length === 0) return null;
  const keys: SkillKey[] = ['Q', 'W', 'E', 'R'];
  if (!keys.every((k) => typeof i.ranks[k] === 'number')) return null;
  const rank = (k: SkillKey) => i.ranks[k]!;
  const spent = keys.reduce((a, k) => a + rank(k), 0);
  const unspent = Math.min(i.level, 18) - spent;
  if (unspent <= 0) return null;
  const games = i.games ?? 0;
  const can = (k: SkillKey) => rank(k) < maxRank(k, i.level) && rank(k) < (k === 'R' ? 3 : 5);
  const mk = (skill: SkillKey, reason: string): SkillHint => ({
    unspent,
    skill,
    reason,
    games,
    order: i.order.filter((x) => x !== 'R'),
  });

  if (can('R'))
    return mk(
      'R',
      `la R se puede subir desde el nivel ${rank('R') === 0 ? 6 : rank('R') === 1 ? 11 : 16}`,
    );

  if (i.level <= 3 && i.start && i.start.length >= i.level) {
    // Cuántas veces aparece cada letra en los primeros `level` niveles del inicio de la meta.
    const want: Partial<Record<SkillKey, number>> = {};
    for (const k of i.start.slice(0, i.level)) want[k] = (want[k] ?? 0) + 1;
    for (const k of i.start.slice(0, i.level))
      if (rank(k) < (want[k] ?? 0) && can(k))
        return mk(k, `inicio de la meta: ${i.start.slice(0, 3).join(' ')}`);
  }
  for (const k of i.order)
    if (k !== 'R' && can(k))
      return mk(k, `orden de la meta: ${i.order.filter((x) => x !== 'R').join(' > ')}`);
  for (const k of ['Q', 'W', 'E'] as const)
    if (can(k)) return mk(k, 'las demás ya están al máximo');
  return null;
}

/** "Q>E>W" → ['Q','E','W'] (descarta lo que no sea una habilidad). */
export const parseSkillLetters = (s: string): SkillKey[] =>
  s.split(/[>,]|/).filter((x): x is SkillKey => SkillKey.safeParse(x).success);
