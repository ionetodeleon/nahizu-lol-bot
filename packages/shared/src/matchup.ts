import { z } from 'zod';
import raw from './power-peaks.json';

/** Habilidad de un campeón (de Data Dragon, en es_MX). */
export const SpellFact = z.object({
  key: z.enum(['Q', 'W', 'E', 'R']),
  name: z.string(),
  /** Enfriamiento por rango (segundos). */
  cooldown: z.array(z.number()),
  description: z.string(),
});
export type SpellFact = z.infer<typeof SpellFact>;

export const PEAKS: {
  default: { levels: number[]; items: number[] };
  champions: Record<string, { levels: number[]; items: number[] }>;
} = raw;
export const peaksOf = (name: string) => PEAKS.champions[name] ?? PEAKS.default;

/** Lo que se sabe del rival de línea (el LLM, si hay, redacta SOLO a partir de esto). */
export interface MatchupFacts {
  me: string;
  rival: string;
  rivalSpells: SpellFact[];
  /** Winrate del emparejamiento con su muestra (`null` si no hay). */
  matchup: { winrate: number; games: number } | null;
  rivalPeaks: { levels: number[]; items: number[] };
  myPeaks: { levels: number[]; items: number[] };
  minSample: number;
}

export const MatchupBullets = z.object({
  bullets: z.array(z.string().min(5).max(120)).min(1).max(4),
});
export type MatchupBullets = z.infer<typeof MatchupBullets>;

export const MatchupSheet = z.object({
  me: z.string(),
  rival: z.string(),
  bullets: z.array(z.object({ text: z.string(), source: z.enum(['datos', 'ia']) })),
  matchup: z.object({ winrate: z.number(), games: z.number().int() }).nullable(),
  /** Habilidad clave del rival con su enfriamiento al nivel 1. */
  keySpell: z.object({ key: z.string(), name: z.string(), cooldown: z.number() }).nullable(),
});
export type MatchupSheet = z.infer<typeof MatchupSheet>;

const CC_WORDS =
  /aturd|inmoviliz|ancla|silenci|por los aires|atrapa|arrastr|empuj|miedo|encant|ralentiz|petrific/i;
const clip = (s: string, n = 120) => (s.length <= n ? s : `${s.slice(0, n - 1).trimEnd()}…`);
const num = (n: number) => (Math.round(n * 10) / 10).toLocaleString('es-MX');

/** La habilidad de las normales (Q/W/E) a esquivar: la primera que aturde, ancla o frena; si no hay, la Q. */
export function keySpellOf(spells: readonly SpellFact[]): SpellFact | null {
  const basics = spells.filter((s) => s.key !== 'R');
  return (
    basics.find((s) => CC_WORDS.test(s.description)) ?? basics.find((s) => s.key === 'Q') ?? null
  );
}

/** Los puntos de la ficha con solo datos duros (los que se muestran sin IA): máximo 4, hasta 120 caracteres cada uno. */
export function hardBullets(f: MatchupFacts): string[] {
  const out: string[] = [];
  const key = keySpellOf(f.rivalSpells);
  const cd = key?.cooldown[0];
  if (key && cd) {
    out.push(clip(`Esquivá su ${key.key} (${key.name}): enfría ${num(cd)} s al nivel 1.`));
    out.push(clip(`Tradeá apenas la gaste: tiene ${num(cd)} s sin ella.`));
  }
  const lv = f.rivalPeaks.levels;
  if (lv.length > 0)
    out.push(clip(`${f.rival} pega fuerte en los niveles ${lv.join(', ')}; ahí jugá más seguro.`));
  if (f.matchup && f.matchup.games >= 10)
    out.push(
      f.matchup.games >= f.minSample
        ? `Emparejamiento: ${Math.round(f.matchup.winrate * 100)} % de victorias (n=${f.matchup.games}).`
        : `Emparejamiento preliminar: ${Math.round(f.matchup.winrate * 100)} % (n=${f.matchup.games}, poca muestra).`,
    );
  return out.slice(0, 4);
}

/** Prompt para la IA: solo datos, sin permiso para inventar. */
export const MATCHUP_SYSTEM_PROMPT = `Sos el asistente de Nahizu Sensei (League of Legends, LAS). Hablás en español latinoamericano, directo.
Con los datos que te paso ("datos") escribí entre 3 y 4 consejos para jugar la línea contra el rival. PROHIBIDO afirmar algo que no esté en los datos: ni números, ni habilidades, ni niveles que no figuren. Cada consejo: máximo 120 caracteres, una sola idea. Incluí: la habilidad clave del rival a esquivar y su enfriamiento al nivel 1, cuándo tradear (por ejemplo "después de que tire la Q"), los niveles en que pega fuerte y el winrate del emparejamiento con su muestra (si hay).`;

/** Controla que la IA no haya inventado cifras: todo número que aparezca tiene que estar en los datos. */
export function bulletsErrors(bullets: readonly string[], f: MatchupFacts): string[] {
  // Del 1 al 5 se permite siempre («nivel 1», «2 ítems», «rango 3»): no son datos que alguien pueda inventar.
  const allowed = new Set<string>(['1', '2', '3', '4', '5']);
  const add = (n: number) => {
    allowed.add(String(Math.round(n)));
    allowed.add(String(Math.round(n * 10) / 10));
    allowed.add(num(n));
  };
  for (const s of f.rivalSpells) for (const c of s.cooldown) add(c);
  for (const l of [
    ...f.rivalPeaks.levels,
    ...f.myPeaks.levels,
    ...f.rivalPeaks.items,
    ...f.myPeaks.items,
  ])
    add(l);
  if (f.matchup) {
    add(f.matchup.games);
    add(f.matchup.winrate * 100);
  }
  const problems: string[] = [];
  for (const b of bullets)
    for (const m of b.match(/\d+(?:[.,]\d+)?/g) ?? []) {
      const n = m.replace(',', '.');
      if (!allowed.has(m) && !allowed.has(n) && !allowed.has(String(Math.round(Number(n)))))
        problems.push(`número que no está en los datos: ${m}`);
    }
  return problems;
}

export function sheetFrom(
  f: MatchupFacts,
  bullets: ReadonlyArray<{ text: string; source: 'datos' | 'ia' }>,
): MatchupSheet {
  const key = keySpellOf(f.rivalSpells);
  return {
    me: f.me,
    rival: f.rival,
    bullets: [...bullets],
    matchup: f.matchup,
    keySpell:
      key && key.cooldown[0] ? { key: key.key, name: key.name, cooldown: key.cooldown[0] } : null,
  };
}
