import { describe, expect, it } from 'vitest';
import type { DdragonLocaleData, LivePlayer, LiveSnapshot, ServerEvent } from '@lolcoach/shared';
import { loadConfig } from '../src/config';
import { openMemoryDb } from '../src/db';
import type { ParticipantRow } from '../src/meta/extract';
import { MetaService } from '../src/meta/provider';
import { MetaStore } from '../src/meta/store';
import { GamePipeline } from '../src/pipeline';
import { StateStore } from '../src/state';
import { CHAMPS, ITEMS, player, snapshot } from '../../../packages/shared/test/helpers/catalog';

const config = loadConfig({ MOCK: '1' });
const ddragon = {
  get: (): DdragonLocaleData => ({
    locale: 'es_MX',
    items: ITEMS,
    runes: [],
    spells: [],
    champions: Object.values(CHAMPS),
  }),
};

function harness(meta?: MetaService) {
  const state = new StateStore(config);
  const events: ServerEvent[] = [];
  const orig = state.hub.broadcast.bind(state.hub);
  state.hub.broadcast = (e, sticky) => (events.push(e), orig(e, sticky));
  const warnings: Array<{ o: object; m?: string }> = [];
  const pipeline = new GamePipeline(state, ddragon, 'es_MX', meta, {
    warn: (o, m) => warnings.push({ o, ...(m ? { m } : {}) }),
  });
  const diffs = () => events.flatMap((e) => (e.type === 'diff' ? e.events : []));
  return { state, pipeline, warnings, diffs };
}

const jinx = (ids: number[], extra: Partial<LivePlayer> = {}) =>
  player({ champ: CHAMPS.Jinx!, ids, position: 'bottom', ...extra });
const foe = (c: keyof typeof CHAMPS, ids: number[] = []) => player({ champ: CHAMPS[c]!, ids });
const apTeam = () => [
  foe('Karma'),
  foe('Evelynn', [3089]),
  foe('Syndra', [3089]),
  foe('Veigar'),
  foe('Lux'),
];
const at = (t: number, me: LivePlayer, enemies: LivePlayer[], gold = 1500): LiveSnapshot =>
  snapshot(me, enemies, { gold, time: t });

describe('misiones de rol y evoluciones por el pipeline (partida de Samira/ADC)', () => {
  it('botas mejoradas por la misión de ADC: es una mejora, sigue contando como "ya tengo botas" y no vuelve a recomendar botas', () => {
    const h = harness();
    h.pipeline.push(at(800, jinx([3006, 3031]), apTeam()));
    expect(h.state.recommendation?.boots).toBeNull(); // ya tenía las del Berserker
    h.pipeline.push(at(801, jinx([3172, 3031]), apTeam())); // la misión las convierte en otro ítem (no comprable)
    const types = h.diffs().map((d) => d.type);
    expect(types).toContain('own_item_upgraded');
    expect(types).not.toContain('own_item_sold');
    expect(types).not.toContain('own_item_bought');
    expect(h.diffs()).toContainEqual({
      type: 'own_item_upgraded',
      fromId: 3006,
      toId: 3172,
      at: 801,
    });
    expect(h.state.recommendation?.boots).toBeNull(); // ya no pide "Botas de Mercurio"
    expect(h.state.recommendation?.nextItemId).not.toBe(3111);
  });

  it('las botas pendientes son un aviso aparte y la build sigue avanzando (nunca queda trabada en botas)', () => {
    const h = harness();
    h.pipeline.push(at(900, jinx([3031]), apTeam()));
    const r1 = h.state.recommendation!;
    expect(r1.boots).toMatchObject({ itemId: expect.any(Number) });
    expect(ITEMS.find((i) => i.id === r1.nextItemId)?.kind).toBe('legendary'); // el próximo es un legendario, no las botas
    // el jugador compra otro legendario: la recomendación se recalcula (no repite el mismo ítem ni las botas)
    h.pipeline.push(at(960, jinx([3031, 3036]), apTeam()));
    const r2 = h.state.recommendation!;
    expect(r2.nextItemId).not.toBe(r1.nextItemId === 3036 ? r1.nextItemId : -1);
    expect([3031, 3036]).not.toContain(r2.nextItemId); // lo que ya compró no se vuelve a recomendar
    expect(r2.pathIds.every((id) => ![3031, 3036].includes(id))).toBe(true);
  });

  it('desvío: compró un legendario distinto del recomendado → aviso con lo que compró, lo que se esperaba y lo siguiente', () => {
    const h = harness();
    h.pipeline.push(at(900, jinx([3006]), apTeam()));
    const expected = h.state.recommendation!.nextItemId;
    const other = [3031, 3033, 3036, 3071, 3153].find(
      (id) => id !== expected && !ITEMS.find((i) => i.id === expected)?.from.includes(id),
    )!;
    h.pipeline.push(at(960, jinx([3006, other]), apTeam()));
    const note = h.state.recommendation!.note!;
    expect(note).toContain(
      `Compraste ${ITEMS.find((i) => i.id === other)!.name} en lugar de ${ITEMS.find((i) => i.id === expected)!.name}`,
    );
    expect(note).toMatch(/siguiente: /);
    // el aviso no es eterno: se limpia pasados 90 s de partida
    h.pipeline.push(at(1100, jinx([3006, other]), apTeam()));
    expect(h.state.recommendation!.note).toBeNull();
  });

  it('comprar justo lo recomendado (o un componente suyo) no genera aviso', () => {
    const h = harness();
    h.pipeline.push(at(900, jinx([3006]), apTeam()));
    const target = ITEMS.find((i) => i.id === h.state.recommendation!.nextItemId)!;
    const component = target.from[0]!;
    h.pipeline.push(at(930, jinx([3006, component]), apTeam()));
    expect(h.state.recommendation!.note).toBeNull();
  });

  /** Pipeline con ítems extra en el catálogo (cadenas de evolución con sus recetas, como en Data Dragon). */
  const withCatalog = (
    h: ReturnType<typeof harness>,
    extra: Array<Partial<(typeof ITEMS)[number]> & { id: number; name: string }>,
  ) => {
    const items = [
      ...ITEMS,
      ...extra.map((e) => ({
        ...ITEMS[0]!,
        kind: 'starter' as const,
        from: [],
        goldTotal: 400,
        tags: [],
        ...e,
      })),
    ];
    return new GamePipeline(
      h.state,
      {
        get: () => ({
          locale: 'es_MX',
          items,
          runes: [],
          spells: [],
          champions: Object.values(CHAMPS),
        }),
      },
      'es_MX',
    );
  };

  it('ítem de soporte que evoluciona (Mapamundi → Brújula rúnica → Botín de los mundos): mejoras, no ventas', () => {
    const h = harness();
    const p = withCatalog(h, [
      { id: 3865, name: 'Mapamundi' },
      { id: 3866, name: 'Brújula rúnica', from: [3865], purchasable: false },
      { id: 3867, name: 'Botín de los mundos', from: [3866], purchasable: false },
    ]);
    const support = (ids: number[]) => player({ champ: CHAMPS.Alistar!, ids, position: 'utility' });
    p.push(at(600, support([3865]), [foe('Syndra')]));
    p.push(at(700, support([3866]), [foe('Syndra')]));
    p.push(at(900, support([3867]), [foe('Syndra')]));
    expect(h.diffs()).toEqual(
      expect.arrayContaining([
        { type: 'own_item_upgraded', fromId: 3865, toId: 3866, at: 700 },
        { type: 'own_item_upgraded', fromId: 3866, toId: 3867, at: 900 },
      ]),
    );
    expect(h.diffs().some((d) => d.type === 'own_item_sold' || d.type === 'own_item_bought')).toBe(
      false,
    );
  });

  it('compañero de jungla del rival que evoluciona (Retoño de Pisamusgo): mejora enemiga, no "vendió"', () => {
    const h = harness();
    const p = withCatalog(h, [
      { id: 1103, name: 'Retoño de Pisamusgo', tags: ['Jungle'] },
      { id: 1105, name: 'Pisamusgo', from: [1103], purchasable: false, tags: ['Jungle'] },
    ]);
    const sylas = (ids: number[]) => player({ champ: CHAMPS.Sejuani!, ids, position: 'jungle' });
    p.push(at(500, jinx([3006]), [sylas([1103]), foe('Syndra')]));
    p.push(at(501, jinx([3006]), [sylas([1105]), foe('Syndra')]));
    expect(h.diffs().filter((d) => d.type === 'enemy_item_upgraded')).toEqual([
      {
        type: 'enemy_item_upgraded',
        player: 'E-Sejuani',
        championName: 'Sejuani',
        fromId: 1103,
        toId: 1105,
        at: 501,
      },
    ]);
    expect(h.diffs().some((d) => d.type === 'enemy_item_sold')).toBe(false);
  });

  it('un ítem que Data Dragon no conoce se registra UNA sola vez por id (y no rompe la recomendación)', () => {
    const h = harness();
    for (let t = 900; t < 905; t++)
      h.pipeline.push(at(t, jinx([3006]), [...apTeam().slice(0, 4), foe('Lux', [777_777])]));
    expect(h.warnings.filter((w) => (w.o as { itemId?: number }).itemId === 777_777)).toHaveLength(
      1,
    );
    expect(h.state.recommendation).not.toBeNull();
  });
});

describe('avance de la meta ("Meta: 12/30")', () => {
  const row = (o: Partial<ParticipantRow> = {}): ParticipantRow => ({
    championId: 222,
    role: 'BOTTOM',
    win: true,
    runePage: 'p',
    keystone: 8010,
    shards: '1,2,3',
    spells: '4,7',
    boots: 0,
    itemsFinal: [3031],
    enemyTags: [],
    startItems: null,
    first3: null,
    skillOrder: null,
    skillStart: null,
    ...o,
  });
  const metaWith = (games: number, patch = '16.23') => {
    const store = new MetaStore(openMemoryDb(), { minSample: 30 });
    for (let i = 0; i < games; i++)
      store.insertMatch(
        {
          matchId: `${patch}-${i}`,
          platform: 'la2',
          patch,
          queue: 420,
          duration: 1800,
          hasTimeline: false,
        },
        [row()],
      );
    store.aggregateAll();
    return new MetaService(store, () => '16.23');
  };

  it('con datos insuficientes: no hay meta, pero la recomendación trae cuántas partidas hay contra la mínima', () => {
    const h = harness(metaWith(12));
    h.pipeline.push(at(900, jinx([3006]), apTeam()));
    const r = h.state.recommendation!;
    expect(r.meta).toBeNull();
    expect(r.metaProgress).toEqual({ patch: '16.23', games: 12, minSample: 30 });
  });

  it('sin ninguna partida: 0/30; con muestra suficiente: meta usada y avance completo', () => {
    const empty = harness(metaWith(0));
    empty.pipeline.push(at(900, jinx([3006]), apTeam()));
    expect(empty.state.recommendation!.metaProgress).toEqual({
      patch: '16.23',
      games: 0,
      minSample: 30,
    });
    const full = harness(metaWith(40));
    full.pipeline.push(at(900, jinx([3006]), apTeam()));
    expect(full.state.recommendation!.meta).toMatchObject({
      patch: '16.23',
      games: 40,
      fallback: false,
    });
    expect(full.state.recommendation!.metaProgress).toMatchObject({ games: 40, minSample: 30 });
  });
});
