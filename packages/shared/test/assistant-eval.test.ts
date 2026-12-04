import { describe, expect, it } from 'vitest';
import { CASES, NOW_SEC, understand, evaluate } from './helpers/eval-runner';

describe('asistente: set de evaluación (reglas)', () => {
  it('hay al menos 150 frases, con las seis intenciones', () => {
    expect(CASES.length).toBeGreaterThanOrEqual(150);
    expect(new Set(CASES.map((c) => c.intent)).size).toBe(6);
  });

  it('las reglas aciertan el 100 % de lo que cubren', () => {
    const r = evaluate((text, roster) => understand(text, roster, NOW_SEC));
    const bad = r.rows.filter((x) => x.covered && !x.ok);
    expect(bad.map((x) => `«${x.text}» esperaba [${x.expected}] y entendió [${x.got}]`)).toEqual(
      [],
    );
    expect(r.covered.accuracy).toBe(1);
  });

  it('lo que las reglas no cubren por diseño nunca termina en un campeón equivocado', () => {
    const r = evaluate((text, roster) => understand(text, roster, NOW_SEC));
    const wrong = r.rows.filter(
      (x) => !x.covered && x.gotChampion && x.gotChampion !== x.expectedChampion,
    );
    expect(wrong.map((x) => `«${x.text}» → ${x.got}`)).toEqual([]);
  });
});
