import { normalizeItemId } from './items';

/** Hechizos de invocador que se anotan a mano. `id` = id de Data Dragon (`SummonerFlash`). */
export const CALLOUT_SPELLS = [
  {
    key: 'flash',
    id: 'SummonerFlash',
    short: 'f',
    name: 'Destello',
    words: ['flash', 'f', 'destello'],
  },
  {
    key: 'teleport',
    id: 'SummonerTeleport',
    short: 'tp',
    name: 'Teletransporte',
    words: ['tp', 'teleport', 'teletransporte', 'teleportacion', 'teleporte'],
  },
  {
    key: 'ignite',
    id: 'SummonerDot',
    short: 'ign',
    name: 'Ignición',
    words: ['ignite', 'ignicion', 'encender', 'prender', 'ign'],
  },
  {
    key: 'heal',
    id: 'SummonerHeal',
    short: 'heal',
    name: 'Curar',
    words: ['heal', 'curar', 'curacion'],
  },
  {
    key: 'barrier',
    id: 'SummonerBarrier',
    short: 'barrera',
    name: 'Barrera',
    words: ['barrier', 'barrera'],
  },
  {
    key: 'exhaust',
    id: 'SummonerExhaust',
    short: 'exh',
    name: 'Extenuación',
    words: ['exhaust', 'extenuacion', 'agotar', 'agotamiento', 'extenuar', 'exh'],
  },
  {
    key: 'cleanse',
    id: 'SummonerBoost',
    short: 'limpiar',
    name: 'Limpiar',
    words: ['cleanse', 'limpiar', 'limpieza', 'purificar'],
  },
  {
    key: 'smite',
    id: 'SummonerSmite',
    short: 'castigo',
    name: 'Castigo',
    words: ['smite', 'castigo', 'aplastar'],
  },
  {
    key: 'ghost',
    id: 'SummonerHaste',
    short: 'fantasma',
    name: 'Fantasma',
    words: ['ghost', 'fantasma'],
  },
] as const;
export type CalloutSpell = (typeof CALLOUT_SPELLS)[number]['key'];

/** Un enemigo de la partida actual (de la Live API). */
export interface CalloutEnemy {
  /** Posición en la partida (`top`, `jungle`, …) o vacío. */
  position: string;
  championName: string;
  /** Id de Data Dragon en inglés (`MonkeyKing`), si se conoce. */
  championId?: string | undefined;
}

export interface Callout {
  /** `statement` = «jhin gastó flash» (se registra directo); `question` = «¿jhin gastó flash?» (queda pendiente). */
  kind: 'statement' | 'question';
  enemy: number;
  spell: CalloutSpell;
}

const strip = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9 ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
const squash = (s: string) => strip(s).replace(/ /g, '');

/** Distancia de edición (Levenshtein), para los errores de transcripción («jin» por «jhin»). */
export function distance(a: string, b: string): number {
  const dp = Array.from({ length: a.length + 1 }, (_, i) => [
    i,
    ...Array<number>(b.length).fill(0),
  ]);
  for (let j = 1; j <= b.length; j++) dp[0]![j] = j;
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++)
      dp[i]![j] = Math.min(
        dp[i - 1]![j]! + 1,
        dp[i]![j - 1]! + 1,
        dp[i - 1]![j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
  return dp[a.length]![b.length]!;
}

const NICKNAMES: Array<{ words: string[]; position: string }> = [
  { words: ['jungla', 'jungle', 'jg', 'jungler', 'jungler'], position: 'jungle' },
  { words: ['sup', 'soporte', 'support', 'supp'], position: 'utility' },
  { words: ['mid', 'medio', 'central', 'centro'], position: 'middle' },
  { words: ['top', 'toplane', 'superior'], position: 'top' },
  { words: ['adc', 'bot', 'tirador', 'bottom', 'ad'], position: 'bottom' },
];

const QUESTION_WORDS = /\b(tiene|tienes|tenes|tendra|tendria|le queda|le quedo|ya)\b/;
const NEGATION =
  /\b(no tiene|no tienes|no tenes|sin|no tiene mas|gasto|gastaron|uso|usaron|quemo|ya no)\b/;

/** Palabras que NO son un campeón ni un hechizo (para no confundir «ya» o «tiene» con nombres cortos). */
const STOP = new Set([
  'ya',
  'no',
  'tiene',
  'gasto',
  'uso',
  'el',
  'la',
  'su',
  'su',
  'de',
  'y',
  'sin',
  'le',
  'se',
  'lo',
]);

/** El enemigo que se nombra: por nombre (es_MX o en_US, con errores de transcripción) o por apodo de rol. */
export function findEnemy(text: string, enemies: readonly CalloutEnemy[]): number | null {
  const all = strip(text).split(' ').filter(Boolean);
  const words = all.filter((w) => !STOP.has(w));
  // 1) Apodo de rol (solo si ese rol está en la partida).
  for (const w of words) {
    const nick = NICKNAMES.find((n) => n.words.includes(w));
    if (!nick) continue;
    const i = enemies.findIndex((e) => e.position === nick.position);
    if (i >= 0) return i;
  }
  // 2) Nombre del campeón (con o sin espacios: «lee sin», «leesin»).
  let best: { i: number; d: number } | null = null;
  const grams = new Set<string>(all);
  for (let n = 0; n < all.length - 1; n++) grams.add(all[n]! + all[n + 1]!);
  for (const [i, e] of enemies.entries()) {
    const names = [squash(e.championName), squash(e.championId ?? '')].filter(Boolean);
    for (const name of names)
      for (const g of grams) {
        if (g.length < 3) continue;
        const d = distance(g, name);
        const max = name.length <= 5 ? 1 : 2;
        if (d <= max && (!best || d < best.d)) best = { i, d };
      }
  }
  return best ? best.i : null;
}

/**
 * El hechizo de un nombre que muestra la partida («Destello», «Aplastar», «Prender», «SummonerFlash»…): para dibujar los 2 hechizos de cada rival.
 * `null` si no se reconoce (ese hechizo no tiene timer: ej. Fantasma sí, pero uno nuevo que no conocemos no).
 */
export function spellFromName(name: string): CalloutSpell | null {
  const n = squash(name).replace(/^summoner(?=.)/, '');
  if (!n) return null;
  for (const s of CALLOUT_SPELLS) {
    if (squash(s.id.replace('Summoner', '')) === n || squash(s.name) === n) return s.key;
    if ((s.words as readonly string[]).some((w) => w.length > 1 && squash(w) === n)) return s.key;
  }
  return null;
}

/** El hechizo que se nombra (sinónimos en español e inglés; «f» solo si va suelto). */
export function findSpell(text: string): CalloutSpell | null {
  const words = strip(text).split(' ');
  for (const s of CALLOUT_SPELLS)
    if (words.some((w) => w.length > 1 && (s.words as readonly string[]).includes(w))) return s.key;
  // «f» suelta = Destello.
  if (words.includes('f')) return 'flash';
  return null;
}

/**
 * Entiende lo que dijo el jugador sobre los hechizos de un enemigo («jhin gastó flash», «¿el jungla tiene el tp?», «mid no f»). Reglas primero:
 * el campeón o el apodo de rol, el hechizo y si es una afirmación o una pregunta. Si falta cualquiera de los dos, `null` (no se inventa nada).
 */
export function parseCallout(transcript: string, enemies: readonly CalloutEnemy[]): Callout | null {
  const text = strip(transcript);
  if (!text) return null;
  const spell = findSpell(text);
  const enemy = findEnemy(text, enemies);
  if (!spell || enemy === null) return null;
  const hasMark = /[?¿]/.test(transcript);
  const negated = NEGATION.test(text);
  const asks = hasMark || (QUESTION_WORDS.test(text) && !negated);
  return { kind: asks && !(negated && !hasMark) ? 'question' : 'statement', enemy, spell };
}

/** Aceleración de hechizos de invocador VISIBLE en los ítems del enemigo (Botas jonias de la lucidez = 12). Las runas no se ven: no se cuentan. */
export const SUMMONER_HASTE_ITEMS: Record<number, number> = { 3158: 12 };

export function summonerHaste(itemIds: readonly number[]): number {
  return itemIds.reduce((a, id) => a + (SUMMONER_HASTE_ITEMS[normalizeItemId(id)] ?? 0), 0);
}

/** Enfriamiento real: el base de Data Dragon con la aceleración visible (`base × 100 / (100 + aceleración)`). */
export const spellCooldown = (base: number, haste: number): number =>
  Math.round((base * 100) / (100 + Math.max(0, haste)));

/** Texto para pegar en el chat: «jhin no f 14:32» (hechizo gastado) o «jhin f 14:32» si ya volvió. */
export function chatLine(champion: string, spell: CalloutSpell, usedAtSec: number): string {
  const s = CALLOUT_SPELLS.find((x) => x.key === spell)!;
  const m = Math.floor(usedAtSec / 60);
  const sec = String(Math.floor(usedAtSec % 60)).padStart(2, '0');
  return `${champion.toLowerCase()} no ${s.short} ${m}:${sec}`;
}
