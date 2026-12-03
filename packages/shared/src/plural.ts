/**
 * Concordancia de número en español: un ÚNICO helper para todos los textos con cantidades («1 muerte», «2 muertes», «0 partidas»).
 * Usa `Intl.PluralRules` (en español: «one» solo para el 1 exacto; 0, 2, 1,5… van en plural).
 * Nunca armar «${n} muertes» a mano: si el número puede ser 1, pasa por `count`/`plural`.
 */
const rules = new Intl.PluralRules('es-MX');

/** `one` si `n` es exactamente 1; si no, `other`. */
export function plural(n: number, one: string, other: string): string {
  return rules.select(n) === 'one' ? one : other;
}

const fmt = (n: number) => String(n).replace('.', ',');

/** «1 muerte» / «2 muertes» / «0 partidas» / «1,5 muertes». `show` reemplaza el número (ya formateado) en el texto sin cambiar la concordancia. */
export function count(n: number, one: string, other: string, show?: string): string {
  return `${show ?? fmt(n)} ${plural(n, one, other)}`;
}

/** Sustantivos frecuentes (singular, plural) para no repetirlos en cada texto. */
export const NOUN = {
  muerte: ['muerte', 'muertes'],
  victoria: ['victoria', 'victorias'],
  derrota: ['derrota', 'derrotas'],
  partida: ['partida', 'partidas'],
  vez: ['vez', 'veces'],
  item: ['ítem', 'ítems'],
  punto: ['punto', 'puntos'],
  dia: ['día', 'días'],
  minuto: ['minuto', 'minutos'],
  campeon: ['campeón', 'campeones'],
} as const satisfies Record<string, readonly [string, string]>;

/** `n` + sustantivo del catálogo: `noun(2, 'muerte')` → «2 muertes». */
export function noun(n: number, key: keyof typeof NOUN, show?: string): string {
  return count(n, NOUN[key][0], NOUN[key][1], show);
}
