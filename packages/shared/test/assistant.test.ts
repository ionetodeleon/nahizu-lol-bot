import { describe, expect, it } from 'vitest';
import { answerFromRules, buildAssistantContext, type ItemRecommendation } from '../src';
import { CHAMPS as C, player, snapshot } from './helpers/catalog';

const rec = (over: Partial<ItemRecommendation> = {}) =>
  ({
    nextItemId: 3157,
    buyNowIds: [1058],
    buyExtraIds: [],
    pathIds: [],
    reason: 'Syndra te puede matar de golpe y Zhonya te salva.',
    confidence: 0.8,
    source: 'heuristic',
    goldMissing: 0,
    completionCost: 0,
    gameTime: 900,
    stage: 'core',
    ...over,
  }) as ItemRecommendation;

const ctx = (opts: { recommendation?: ItemRecommendation | null } = {}) =>
  buildAssistantContext({
    snapshot: {
      ...snapshot(
        player({ champ: C.Yone!, position: 'middle' }),
        [player({ champ: C.Syndra!, position: 'middle', kills: 4, deaths: 1 })],
        { time: 900, gold: 1234 },
      ),
      events: [
        { id: 1, name: 'DragonKill', time: 700, data: { DragonType: 'Fire', KillerName: 'Yone' } },
      ],
    },
    recommendation: opts.recommendation === undefined ? rec() : opts.recommendation,
    threat: null,
    pregame: null,
    matchup: {
      me: 'Yone',
      rival: 'Syndra',
      bullets: [
        { text: 'Esquivá su Q.', source: 'datos' },
        { text: 'Pega fuerte en el 6.', source: 'datos' },
      ],
      matchup: null,
      keySpell: null,
    },
    itemName: (id) => (id === 3157 ? 'Zhonya' : id === 1058 ? 'Vara' : `ítem ${id}`),
    spellName: (id) => `hechizo ${id}`,
    runeName: (id) => `runa ${id}`,
  });

describe('asistente: contexto y respuestas por reglas', () => {
  it('el contexto trae solo lo visible: minuto, mis datos, el próximo ítem, enemigos, objetivos y el matchup', () => {
    const c = ctx();
    expect(c.minuto).toBe(15);
    expect(c.yo).toMatchObject({ campeon: 'Yone', nivel: 10, oro: 1234 });
    expect(c.proximoItem).toMatchObject({ nombre: 'Zhonya' });
    expect(c.compraAhora).toEqual(['Vara']);
    expect(c.enemigos[0]).toMatchObject({ campeon: 'Syndra', kda: '4/1/0' });
    expect(c.objetivos.dragon).toBe('vuelve en 1:40'); // lo mataron al 11:40 y vuelve a los 5 min
    expect(c.matchup?.consejos).toHaveLength(2);
    expect(c.runas).toBeNull();
  });

  it('«qué me armo», dragón, barón y runas se responden con el contexto', () => {
    const c = ctx();
    expect(answerFromRules('¿qué me armo contra Syndra?', c)).toBe(
      'Lo próximo es Zhonya: Syndra te puede matar de golpe y Zhonya te salva. (Syndra va 4/1/0 con 0 ítems).',
    );
    expect(answerFromRules('cuándo vuelve el dragón', c)).toMatch(/^El dragón vuelve en/);
    expect(answerFromRules('y el barón?', c)).toBe(
      'El barón disponible.'.replace('disponible', c.objetivos.baron),
    );
    expect(answerFromRules('qué runas uso', c)).toMatch(/No tengo tus runas/);
  });

  it('«cómo juego contra X» usa la ficha del matchup solo si X es el rival de línea', () => {
    const c = ctx();
    expect(answerFromRules('¿cómo juego contra Syndra?', c)).toBe(
      'Esquivá su Q. Pega fuerte en el 6.',
    );
    expect(answerFromRules('¿cómo juego contra Zed?', c)).toBeNull(); // sin dato: lo decide la IA o dice que no sabe
  });

  it('sin recomendación o con una pregunta rara no inventa', () => {
    expect(answerFromRules('qué me armo', ctx({ recommendation: null }))).toBe(
      'Todavía no tengo una recomendación de ítem.',
    );
    expect(answerFromRules('¿cuánto es 2 más 2?', ctx())).toBeNull();
  });
});
