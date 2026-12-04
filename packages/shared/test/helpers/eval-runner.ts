import { understand, type RosterPlayer, type Understood } from '../../src';
import { CASES, NOW_SEC, ROSTERS, type EvalCase } from '../fixtures/assistant-eval';

/** Lo que un sistema (reglas, IA o el anterior) entendió de una frase, en la misma forma que lo esperado. */
export interface Prediction {
  intent: string;
  champion?: string | null | undefined;
  spell?: string | null | undefined;
  objective?: string | null | undefined;
  minute?: number | null | undefined;
  ambiguous?: string[] | undefined;
}

export const fromUnderstood = (u: Understood, roster: readonly RosterPlayer[]): Prediction => {
  if (u.kind === 'none') return { intent: 'unknown' };
  if (u.kind === 'ambiguous')
    return {
      intent: u.intent.intent,
      spell: u.intent.spell,
      minute: u.intent.minute,
      ambiguous: u.options.map((i) => roster[i]!.championName),
    };
  return {
    intent: u.intent.intent,
    champion: u.intent.champion,
    spell: u.intent.spell,
    objective: u.intent.objective,
    minute: u.intent.minute,
  };
};

export const describeCase = (c: EvalCase): string =>
  [
    c.intent,
    c.champion,
    c.spell,
    c.objective,
    c.ambiguous ? `¿${c.ambiguous.join(' o ')}?` : '',
    c.minute !== undefined ? `min ${c.minute}` : '',
  ]
    .filter(Boolean)
    .join(' · ');
export const describePrediction = (p: Prediction): string =>
  [
    p.intent,
    p.champion,
    p.spell,
    p.objective,
    p.ambiguous ? `¿${p.ambiguous.join(' o ')}?` : '',
    p.minute != null ? `min ${p.minute}` : '',
  ]
    .filter(Boolean)
    .join(' · ');

/** ¿Lo entendido coincide con lo esperado? Solo se comparan los campos que el caso espera. */
export function matches(c: EvalCase, p: Prediction): boolean {
  if (p.intent !== c.intent) return false;
  if (c.ambiguous) {
    const got = new Set(p.ambiguous ?? []);
    return got.size === c.ambiguous.length && c.ambiguous.every((n) => got.has(n));
  }
  if (p.ambiguous && p.ambiguous.length > 0) return false;
  if (c.champion !== undefined && p.champion !== c.champion) return false;
  if (c.spell !== undefined && p.spell !== c.spell) return false;
  if (c.objective !== undefined && p.objective !== c.objective) return false;
  if (c.minute !== undefined && (p.minute == null || Math.abs(p.minute - c.minute) > 0.05))
    return false;
  return true;
}

export interface EvalRow {
  text: string;
  expected: string;
  got: string;
  ok: boolean;
  /** Las reglas lo cubren a propósito (`rules !== false`). */
  covered: boolean;
  intent: string;
  /** Campeón que entendió el sistema (para detectar un campeón inventado). */
  gotChampion: string | null;
  expectedChampion: string | null;
}
export interface EvalResult {
  rows: EvalRow[];
  all: { total: number; ok: number; accuracy: number };
  covered: { total: number; ok: number; accuracy: number };
  byIntent: Record<string, { total: number; ok: number; accuracy: number }>;
}
const stat = (rows: EvalRow[]) => ({
  total: rows.length,
  ok: rows.filter((r) => r.ok).length,
  accuracy: rows.length ? rows.filter((r) => r.ok).length / rows.length : 1,
});

/** Corre el set completo con `predict` (síncrono, como las reglas). */
export function evaluate(
  predict: (text: string, roster: RosterPlayer[]) => Understood | Prediction,
  cases: EvalCase[] = CASES,
): EvalResult {
  const rows = cases.map((c): EvalRow => {
    const roster = ROSTERS[c.roster]!;
    const raw = predict(c.text, roster);
    const p = 'kind' in raw ? fromUnderstood(raw, roster) : raw;
    return {
      text: c.text,
      expected: describeCase(c),
      got: describePrediction(p),
      ok: matches(c, p),
      covered: c.rules !== false,
      intent: c.intent,
      gotChampion: p.champion ?? null,
      expectedChampion: c.champion ?? null,
    };
  });
  return summarize(rows);
}

export function summarize(rows: EvalRow[]): EvalResult {
  const byIntent: EvalResult['byIntent'] = {};
  for (const r of rows) (byIntent[r.intent] ??= { total: 0, ok: 0, accuracy: 0 }).total++;
  for (const k of Object.keys(byIntent)) byIntent[k] = stat(rows.filter((r) => r.intent === k));
  return { rows, all: stat(rows), covered: stat(rows.filter((r) => r.covered)), byIntent };
}

export { CASES, NOW_SEC, ROSTERS, understand };
