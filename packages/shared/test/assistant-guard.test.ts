import { describe, expect, it } from 'vitest';
import { guardIntent, understand, type Intent } from '../src';
import { CASES, NOW_SEC, ROSTERS } from './fixtures/assistant-eval';

const I = (over: Partial<Intent>): Intent => ({
  intent: 'unknown',
  champion: null,
  spell: null,
  minute: null,
  objective: null,
  ...over,
});
const g = (text: string, i: Intent) => guardIntent(text, text, i).intent;

describe('guardia de la IA: solo un verbo o palabra clara dispara una acción', () => {
  it('las lecturas equivocadas de la IA en el set de evaluación quedan en unknown', () => {
    expect(g('jinx está pusheando', I({ intent: 'matchup_question', champion: 'Jinx' }))).toBe(
      'unknown',
    );
    expect(g('el jungla está en top', I({ intent: 'matchup_question', champion: 'Lee Sin' }))).toBe(
      'unknown',
    );
    expect(g('jinx tiene muchas kills', I({ intent: 'matchup_question', champion: 'Jinx' }))).toBe(
      'unknown',
    );
    expect(g('gastó flash', I({ intent: 'spell_used', spell: 'flash' }))).toBe('unknown'); // sin campeón
    expect(g('ahri gastó flash', I({ intent: 'spell_used', spell: 'flash', minute: 10 }))).toBe(
      'unknown',
    );
  });

  it('«viene el jungla», «cuidado bot», «jinx flash» nunca dan un temporizador', () => {
    for (const t of ['viene el jungla', 'cuidado bot', 'jinx flash', 'ojo con el jungla'])
      expect(g(t, I({ intent: 'spell_used', champion: 'Jinx', spell: 'flash' })), t).toBe(
        'unknown',
      );
  });

  it('con verbo claro se mantiene (gastó/usó/tiró/sin/quemó…)', () => {
    for (const t of [
      'jinx gastó flash',
      'jinx usó flash',
      'jinx tiró flash',
      'jinx sin flash',
      'la de la selva quemó el salto',
    ])
      expect(g(t, I({ intent: 'spell_used', champion: 'Jinx', spell: 'flash' })), t).toBe(
        'spell_used',
      );
    expect(
      g('¿jinx tiene flash?', I({ intent: 'spell_query', champion: 'Jinx', spell: 'flash' })),
    ).toBe('spell_query');
  });

  it('objetivo, build y matchup piden su palabra', () => {
    expect(g('hola', I({ intent: 'objective_query', objective: 'dragon' }))).toBe('unknown');
    expect(g('cuándo sale el nashor', I({ intent: 'objective_query', objective: 'baron' }))).toBe(
      'objective_query',
    );
    expect(g('qué hora es', I({ intent: 'build_question' }))).toBe('unknown');
    expect(
      g(
        'qué le compro a esa que pega con cohetes',
        I({ intent: 'build_question', champion: 'Jinx' }),
      ),
    ).toBe('build_question');
    expect(
      g(
        'cómo le hago frente al mago del medio',
        I({ intent: 'matchup_question', champion: 'Syndra' }),
      ),
    ).toBe('matchup_question');
  });

  it('las frases de acción del set (incluidas las que resuelve la IA) pasan la guardia', () => {
    for (const c of CASES) {
      if (c.intent === 'unknown') continue;
      const intent = I({
        intent: c.intent,
        champion: c.champion ?? null,
        spell: (c.spell as Intent['spell']) ?? null,
        objective: c.objective ?? null,
      });
      if (c.ambiguous) continue; // el empate de nombres lo pregunta la regla, no pasa por acá
      expect(guardIntent(c.text, c.text, intent).intent, c.text).toBe(c.intent);
    }
  });

  it('las reglas no anotan nada de las frases negativas', () => {
    for (const c of CASES.filter((x) => x.intent === 'unknown')) {
      const u = understand(c.text, ROSTERS[c.roster]!, NOW_SEC);
      expect(u.kind === 'intent' || u.kind === 'ambiguous', c.text).toBe(false);
    }
  });
});
