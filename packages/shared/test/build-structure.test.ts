import { describe, expect, it } from 'vitest';
import {
  ARCHETYPES,
  archetypeOf,
  buildAdvice,
  simulateBuild,
  templateItemIds,
  toItemRecommendation,
  type MetaProvider,
} from '../src';
import {
  COMPS,
  REAL_CHAMPION_MAP,
  REAL_CHAMPS as C,
  REAL_INDEX,
  rplayer,
  rsnapshot,
} from './helpers/catalog-real';

const base = { champions: REAL_CHAMPION_MAP, items: REAL_INDEX };
const me = (champ: keyof typeof C, ids: number[] = [], position = 'bottom') =>
  rplayer(C[champ], { ids, position });
const advise = (
  champ: keyof typeof C,
  ids: number[],
  comp: keyof typeof COMPS,
  o: { gold?: number; time?: number; position?: string } = {},
) =>
  buildAdvice({
    ...base,
    snapshot: rsnapshot(me(champ, ids, o.position), COMPS[comp](), { gold: o.gold, time: o.time }),
  });

const DEFENSIVE_FIRST = [3026, 3157, 3102, 3143, 3075, 3084, 3083, 3742]; // Ángel, Zhonya, Banshee, Randuin, Espinas…

describe('estructura de la build: iniciales → core → botas → situacionales', () => {
  it('minuto 0: se recomiendan ítems iniciales, nunca un legendario defensivo (el bug de Samira)', () => {
    const a = advise('Samira', [], 'ad', { time: 0, gold: 500 });
    expect(a.build?.stage).toBe('starting');
    expect(a.build!.startingIds.length).toBeGreaterThan(0);
    for (const id of a.build!.startingIds) expect(REAL_INDEX.get(id)?.kind).not.toBe('legendary');
    expect(a.plan?.buyNow.every((i) => i.goldTotal <= 500)).toBe(true);
    expect(a.next && DEFENSIVE_FIRST.includes(a.next.item.id)).toBe(false);
  });

  it('primer ítem core: sale de la plantilla del arquetipo, igual contra cualquier composición', () => {
    const ids = (comp: keyof typeof COMPS) =>
      advise('Samira', [1055, 2003], comp, { time: 400 }).build!.options.map((o) => o.item.id);
    expect(ids('ap')).toEqual(ids('ad'));
    expect(ids('ap')).toEqual(ids('mixed'));
    const a = advise('Samira', [1055], 'ap', { time: 400 });
    expect(a.build?.stage).toBe('core');
    expect(a.build?.coreSource).toBe('plantilla');
    expect(a.build?.coreIndex).toBe(1);
  });

  it('la composición solo toca situacionales y botas', () => {
    const core = ['Samira'] as const;
    const apAdvice = advise(core[0], [3031, 3006, 3036, 3033], 'ap', { time: 1500, gold: 4000 });
    const adAdvice = advise(core[0], [3031, 3006, 3036, 3033], 'ad', { time: 1500, gold: 4000 });
    expect(apAdvice.build?.stage).toBe('situational');
    const top = (a: typeof apAdvice) => a.build!.options.map((o) => o.item.id);
    expect(top(apAdvice)).not.toEqual(top(adAdvice));
    // contra AP aparece algo de resistencia mágica; contra AD, armadura
    const kinds = (a: typeof apAdvice) =>
      a.build!.options.map((o) => REAL_INDEX.get(o.item.id)!.tags);
    expect(kinds(apAdvice).flat()).toContain('SpellBlock');
    expect(kinds(adAdvice).flat()).toContain('Armor');
  });

  it('con el primer legendario viene el paso de botas, y luego sigue el core', () => {
    const afterFirst = advise('Samira', [1055, 3031], 'ap', { time: 900, gold: 3000 });
    expect(afterFirst.build?.stage).toBe('boots');
    expect(REAL_INDEX.get(afterFirst.next!.item.id)?.kind).toBe('boots');
    const afterBoots = advise('Samira', [3031, 3006], 'ap', { time: 960, gold: 3000 });
    expect(afterBoots.build?.stage).toBe('core');
    expect(afterBoots.build?.coreIndex).toBe(2);
  });

  it('un ítem defensivo no es la primera compra, salvo la excepción documentada con composición extrema', () => {
    const normal = advise('Samira', [1055], 'mixed', { time: 500, gold: 3000 });
    expect(normal.build?.exception).toBeFalsy();
    expect(DEFENSIVE_FIRST).not.toContain(normal.next!.item.id);
  });

  it('camino empezado: con Puñal Serrado comprado se sigue un ítem que lo usa y no se cambia de rumbo', () => {
    const a = advise('Yone', [1055, 3134], 'ad', { time: 450, gold: 600, position: 'middle' });
    expect(a.build?.stage).toBe('core');
    const target = a.next!.item;
    const uses = (id: number) => REAL_INDEX.get(id)!.from.includes(3134);
    expect(uses(target.id) || a.build!.notes.some((n) => /primero|Seguís|ya tenés/i.test(n))).toBe(
      true,
    );
  });
});

describe('botas por defecto y cambios situacionales', () => {
  const boots = (
    comp: ReturnType<(typeof COMPS)[keyof typeof COMPS]>,
    champ: keyof typeof C = 'Samira',
  ) =>
    buildAdvice({
      ...base,
      snapshot: rsnapshot(me(champ, [3031]), comp, { time: 900, gold: 3000 }),
    }).build!;
  const cc = () => [C.Alistar, C.Sejuani, C.Ornn, C.Janna, C.Karma].map((c) => rplayer(c));
  const autos = () => [
    rplayer(C.Caitlyn, { ids: [3031] }),
    rplayer(C.KogMaw, { ids: [3085] }),
    rplayer(C.Samira, { ids: [3031] }),
    rplayer(C.Zed, { ids: [3036] }),
    rplayer(C.Darius),
  ];

  it('ADC crítico y luchador crítico: Grebas del Berserker por defecto, contra AP o AD normal', () => {
    for (const champ of ['Samira', 'Yone'] as const)
      for (const comp of [COMPS.ap(), COMPS.ad(), COMPS.mixed()]) {
        const b = boots(comp, champ);
        expect(b.stage).toBe('boots');
        expect(b.options.map((o) => o.item.id)).toEqual([3006]);
      }
  });

  it('Mercurio solo con control duro alto', () => {
    expect(boots(cc()).options.map((o) => o.item.id)).toEqual([3111, 3006]);
  });

  it('Punteras de acero solo con un equipo AD de autoataques pesado', () => {
    expect(boots(autos()).options.map((o) => o.item.id)).toEqual([3047, 3006]);
  });
});

describe('ítems condicionales fuera del core', () => {
  const ids = (a: ReturnType<typeof buildAdvice>) => [
    ...a.build!.options.map((o) => o.item.id),
    ...a.candidates.map((c) => c.item.id),
  ];
  it('ninguna plantilla los lleva en el core', () => {
    for (const t of Object.values(ARCHETYPES.archetypes))
      for (const id of t.core.flat())
        expect(ARCHETYPES.condicionales[String(id)], String(id)).toBeUndefined();
  });

  it('contra AP frágil (sin armadura ni curación) no aparecen Dominik ni Recordatorio Mortal', () => {
    const squishy = [C.Karma, C.Evelynn, C.Syndra, C.Veigar, C.Lux].map((c) =>
      rplayer(c, { ids: [3089, 3116, 3135] }),
    ); // tan avanzados como vos: nadie está atrasado
    const a = buildAdvice({
      ...base,
      snapshot: rsnapshot(me('Samira', [3031, 3072, 6676, 3006]), squishy, {
        time: 1500,
        gold: 5000,
      }),
    });
    expect(a.build?.stage).toBe('situational');
    expect(ids(a)).not.toContain(3036);
    expect(ids(a)).not.toContain(3033);
  });

  it('contra tanques aparece Dominik como situacional; contra curación, Recordatorio Mortal', () => {
    const tanks = buildAdvice({
      ...base,
      snapshot: rsnapshot(me('Samira', [3031, 3072, 6676, 3006]), COMPS.ad(), {
        time: 1500,
        gold: 5000,
      }),
    });
    expect(tanks.build?.options.map((o) => o.item.id)).toContain(3036);
  });
});

describe('core de la meta', () => {
  const meta = (ids: number[], reliable = true) => ({
    itemStat: () => undefined,
    coreBuild: () => ({ ids, games: 300, winrate: 0.56, reliable }),
    startItems: () => [1055, 2003],
  });
  const withMeta = (ids: number[], m: ReturnType<typeof meta>, time = 400) =>
    buildAdvice({
      ...base,
      snapshot: rsnapshot(me('Samira', ids), COMPS.ap(), { time, gold: 3000 }),
      meta: m,
    });

  it('con muestra confiable el core sale de la meta (y manda sobre la plantilla)', () => {
    const a = withMeta([1055], meta([3036, 3031, 3033]));
    expect(a.build?.coreSource).toBe('meta');
    expect(a.build?.options.map((o) => o.item.id)).toEqual([3036]);
    const b = withMeta([3036, 3006], meta([3036, 3031, 3033]));
    expect(b.build?.options.map((o) => o.item.id)).toEqual([3031]);
  });

  it('sin muestra confiable se usa la plantilla del arquetipo', () => {
    const a = withMeta([1055], meta([3036, 3031, 3033], false));
    expect(a.build?.coreSource).toBe('plantilla');
  });

  it('los iniciales de la meta mandan al minuto 0', () => {
    const a = buildAdvice({
      ...base,
      snapshot: rsnapshot(me('Samira'), COMPS.ap(), { time: 0, gold: 500 }),
      meta: meta([3036, 3031, 3033]),
    });
    expect(a.build?.startingIds).toEqual([1055, 2003]);
  });
});

describe('coherencia por arquetipo', () => {
  it('cada campeón de prueba cae en el arquetipo esperado', () => {
    expect(archetypeOf(C.Samira)).toBe('adc_crit');
    expect(archetypeOf(C.KogMaw)).toBe('adc_onhit');
    expect(archetypeOf(C.Yone)).toBe('crit_melee');
    expect(archetypeOf(C.Swain)).toBe('mage_battle');
    expect(archetypeOf(C.Syndra)).toBe('mage_burst');
    expect(archetypeOf(C.Zed)).toBe('assassin_ad');
    expect(archetypeOf(C.Evelynn)).toBe('assassin_ap');
    expect(archetypeOf(C.Darius)).toBe('juggernaut');
    expect(archetypeOf(C.Ornn)).toBe('tank');
    expect(archetypeOf(C.Janna)).toBe('enchanter');
  });

  const CASES: Array<[champ: keyof typeof C, comp: keyof typeof COMPS, position: string]> = [
    ['Samira', 'ap', 'bottom'],
    ['Samira', 'ad', 'bottom'],
    ['Samira', 'mixed', 'bottom'],
    ['Syndra', 'ad', 'middle'],
    ['Syndra', 'mixed', 'middle'],
    ['Zed', 'ap', 'middle'],
    ['Darius', 'mixed', 'top'],
    ['Ornn', 'ad', 'top'],
    ['Janna', 'mixed', 'utility'],
  ];
  it.each(CASES)(
    '%s vs %s: la build completa es coherente con su clase',
    (champ, comp, position) => {
      const { steps } = simulateBuild(
        {
          ...base,
          snapshot: rsnapshot(me(champ, [], position), COMPS[comp](), { gold: 500, time: 0 }),
        },
        { steps: 10 },
      );
      expect(steps[0]?.stage).toBe('starting');
      const bought = steps.flatMap((s) => s.items);
      const legendaries = bought.filter((i) => i.kind === 'legendary');
      expect(legendaries.length).toBeGreaterThanOrEqual(4);
      expect(new Set(legendaries.map((i) => i.id)).size).toBe(legendaries.length); // sin repetidos
      // el orden de etapas respeta la estructura: iniciales → core → botas → … → situacionales
      const order = ['starting', 'core', 'boots', 'situational'];
      const idx = steps.map((s) => order.indexOf(s.stage));
      expect(idx[0]).toBe(0);
      const firstSituational = idx.indexOf(3);
      if (firstSituational >= 0) expect(idx.slice(0, firstSituational).includes(1)).toBe(true);
      // el primer legendario no es defensivo (salvo tanques/soportes, que sí empiezan por ellos)
      const first = legendaries[0]!;
      if (!['tank', 'enchanter'].includes(archetypeOf(C[champ]))) {
        expect(DEFENSIVE_FIRST).not.toContain(first.id);
      }
      // ningún ítem de otra clase: un AD puro sin poder de habilidad y un AP sin daño de ataque
      const tags = legendaries.flatMap((i) => i.tags);
      const pure = archetypeOf(C[champ]);
      if (pure.startsWith('adc') || pure === 'assassin_ad')
        expect(tags).not.toContain('SpellDamage');
      if (pure.startsWith('mage') || pure === 'assassin_ap') {
        expect(legendaries.some((i) => i.tags.includes('CriticalStrike'))).toBe(false);
      }
    },
  );
});

describe('plantillas por arquetipo (JSON editable)', () => {
  it('todos los ítems de las plantillas existen y son del tipo esperado en el catálogo de prueba', () => {
    const known = new Set(REAL_INDEX.byId.keys());
    const missing = templateItemIds().filter((id) => !known.has(id));
    // El catálogo de prueba no incluye componentes iniciales raros, pero sí todo lo comprable de las plantillas.
    expect(missing, `faltan en el catálogo de prueba: ${missing.join(', ')}`).toEqual([]);
  });

  it('cada plantilla define iniciales, 3 pools de core y botas', () => {
    for (const [name, t] of Object.entries(ARCHETYPES.archetypes)) {
      expect(t.iniciales.length, name).toBeGreaterThan(0);
      expect(t.core, name).toHaveLength(3);
      expect(t.botas.length, name).toBeGreaterThan(0);
    }
  });
});

describe('botas, situacionales y muestra desde la meta', () => {
  const full = (over: Partial<MetaProvider>): MetaProvider => ({
    itemStat: () => undefined,
    minSample: 30,
    ...over,
  });
  const run = (
    ids: number[],
    comp: ReturnType<(typeof COMPS)[keyof typeof COMPS]>,
    meta?: MetaProvider,
    champ: keyof typeof C = 'Samira',
    time = 900,
  ) =>
    buildAdvice({
      ...base,
      snapshot: rsnapshot(me(champ, ids), comp, { time, gold: 4000 }),
      meta,
      topN: 40,
    });

  it('botas: con muestra de la meta, la más jugada y ganadora es el default; sin muestra, la del arquetipo', () => {
    const meta = full({
      bootsDefault: () => ({ id: 3047, games: 80, winrate: 0.55, reliable: true }),
    });
    const a = run([3031], COMPS.ap(), meta);
    expect(a.build?.stage).toBe('boots');
    expect(a.build?.options.map((o) => o.item.id)).toEqual([3047]);
    expect(a.build?.bootsSource).toBe('meta');
    expect(a.build?.sample).toMatchObject({ games: 80, preliminary: false });
    // Muestra chica propia (poquitas partidas con botas): se usa igual, con el aviso «muestra chica».
    const weak = full({
      bootsDefault: () => ({ id: 3047, games: 5, winrate: 0.9, reliable: false, source: 'own' }),
    });
    const b = run([3031], COMPS.ap(), weak);
    expect(b.build?.options.map((o) => o.item.id)).toEqual([3047]);
    expect(b.build?.bootsSource).toBe('meta');
    expect(b.build?.sample).toMatchObject({ games: 5, preliminary: true });
    // Prestadas del perfil High elo: también con aviso.
    const hi = full({
      bootsDefault: () => ({
        id: 3047,
        games: 90,
        winrate: 0.5,
        reliable: false,
        source: 'high_elo',
      }),
    });
    const c = run([3031], COMPS.ap(), hi);
    expect(c.build?.bootsSource).toBe('high_elo');
    expect(c.build?.sample).toMatchObject({ games: 90, preliminary: true });
    // Sin ninguna fuente: plantilla por clase (tirador → Grebas del Berserker).
    const none = full({ bootsDefault: () => undefined });
    const d = run([3031], COMPS.ap(), none);
    expect(d.build?.options.map((o) => o.item.id)).toEqual([3006]);
    expect(d.build?.bootsSource).toBe('plantilla');
  });

  it('botas: la base de un tanque NO depende del rival; Mercurio contra mucha magia va solo en la parte adaptada', () => {
    const none = full({ bootsDefault: () => undefined });
    const ap = run([3068], COMPS.ap(), none, 'Ornn');
    const ad = run([3068], COMPS.ad(), none, 'Ornn');
    expect(ap.build?.bootsSource).toBe('plantilla');
    // la base es la misma contra cualquier equipo
    expect(ap.build?.bootsDefaultId).toBe(3047);
    expect(ad.build?.bootsDefaultId).toBe(3047);
    // lo adaptado: contra AP, Mercurio primero y la base después
    const apIds = ap.build!.options.map((o) => o.item.id);
    expect(apIds.slice(0, 2)).toEqual([3111, 3047]);
    expect(ad.build!.options.map((o) => o.item.id)[0]).toBe(3047);
  });

  it('botas: la base es la más COMPRADA de la meta, no la de mejor win rate con menos partidas', () => {
    // (la selección vive en MetaService.bootsDefault; acá, que el engine respeta lo que el proveedor devuelve y no lo reordena por el rival)
    const meta = full({ bootsDefault: () => ({ id: 3158, games: 466, winrate: 0.45, reliable: true }) });
    const ap = run([3031], COMPS.ap(), meta);
    const ad = run([3031], COMPS.ad(), meta);
    expect(ap.build?.bootsDefaultId).toBe(3158);
    expect(ad.build?.bootsDefaultId).toBe(3158);
  });

  it('botas: la composición solo cambia el default con los umbrales (Mercurio con control alto)', () => {
    const meta = full({
      bootsDefault: () => ({ id: 3047, games: 80, winrate: 0.55, reliable: true }),
    });
    const cc = [C.Alistar, C.Sejuani, C.Ornn, C.Janna, C.Karma].map((c) => rplayer(c));
    const a = run([3031], cc, meta);
    expect(a.build?.options.map((o) => o.item.id)).toEqual([3111, 3047]);
  });

  it('situacionales: salen del pool que la meta construye en ese campeón, no del catálogo; la composición ordena entre ellos', () => {
    const pool = [3156, 3026, 3139, 3036, 3033].map((id, i) => ({
      id,
      games: 50 - i,
      winrate: 0.5,
      pickrate: 0.3,
    }));
    const meta = full({ situationalPool: () => pool });
    const owned = [3031, 3072, 6676, 3006];
    const squishy = [C.Karma, C.Evelynn, C.Syndra, C.Veigar, C.Lux].map((c) =>
      rplayer(c, { ids: [3089, 3116, 3135] }),
    ); // tan avanzados como vos: nadie está atrasado
    const ap = run(owned, squishy, meta);
    const ad = run(owned, COMPS.ad(), meta);
    expect(ap.build?.situationalSource).toBe('meta');
    const ids = (a: typeof ap) => a.build!.options.map((o) => o.item.id);
    // Los de la meta van primero (los condicionales sin cumplir quedan afuera); si faltan, se completa con el pool del arquetipo.
    const poolIds = pool.map((p) => p.id);
    for (const id of ids(ap).slice(0, 3)) expect(poolIds, `ap ${id}`).toContain(id);
    for (const id of ids(ad).slice(0, 4)) expect(poolIds, `ad ${id}`).toContain(id);
    expect(ids(ap)).not.toContain(3075); // Cota de Espinas no se arma en este campeón
    expect(ids(ap)).not.toContain(3078); // Trinidad tampoco
    expect(ids(ap)[0]).toBe(3156); // contra AP: Maw antes que Ángel Guardián
    expect(ids(ad)).toContain(3036); // contra tanques: Dominik
    expect(ids(ap)).not.toContain(3036); // …y contra AP frágil no
  });

  it('situacionales: los del core de la meta no se repiten en el pool', () => {
    const meta = full({
      coreBuild: () => ({ ids: [3031, 3072, 6676], games: 100, winrate: 0.5, reliable: true }),
      situationalPool: () =>
        [3031, 3072, 6676, 3156, 3026].map((id) => ({
          id,
          games: 40,
          winrate: 0.5,
          pickrate: 0.3,
        })),
    });
    const a = run([3031, 3072, 6676, 3006], COMPS.ap(), meta);
    const ids = a.build!.options.map((o) => o.item.id);
    for (const core of [3031, 3072, 6676]) expect(ids).not.toContain(core);
    expect(ids.slice(0, 2).sort()).toEqual([3026, 3156]); // primero lo de la meta; después, si faltan, el pool del arquetipo
  });

  it('sin meta: solo ítems del pool del arquetipo (nunca Cota de Espinas ni Trinidad en un luchador crítico)', () => {
    const tpl = ARCHETYPES.archetypes.crit_melee!;
    const allowed = new Set([...tpl.core.flat(), ...tpl.situacionalesExtra]);
    for (const comp of [COMPS.ad(), COMPS.ap(), COMPS.mixed()]) {
      const a = run([3031, 3072, 6333, 3006], comp, undefined, 'Yone');
      expect(a.build?.situationalSource).toBe('plantilla');
      for (const o of a.build!.options)
        expect(allowed.has(o.item.id), String(o.item.id)).toBe(true);
      for (const c of a.candidates) expect(allowed.has(c.item.id), String(c.item.id)).toBe(true);
      expect(a.build!.options.map((o) => o.item.id)).not.toContain(3075);
      expect(a.build!.options.map((o) => o.item.id)).not.toContain(3078);
    }
  });

  it('muestra por paso del core: n de cada ítem y "dato preliminar" bajo el mínimo', () => {
    const meta = full({
      coreBuild: () => ({
        ids: [3031, 3036, 6333],
        games: 105,
        winrate: 0.55,
        reliable: true,
        steps: [
          { id: 3031, games: 105, winrate: 0.55 },
          { id: 3036, games: 32, winrate: 0.6 },
          { id: 6333, games: 17, winrate: 0.7 },
        ],
      }),
    });
    const at = (ids: number[]) => run(ids, COMPS.ap(), meta, 'Yone');
    const first = at([1055]);
    expect(first.build?.sample).toMatchObject({ games: 105, preliminary: false, minSample: 30 });
    const second = at([3031, 3006]);
    expect(second.build?.coreIndex).toBe(2);
    expect(second.build?.sample).toMatchObject({ games: 32, preliminary: false });
    const third = at([3031, 3036, 3006]);
    expect(third.build?.coreIndex).toBe(3);
    expect(third.build?.sample).toMatchObject({ games: 17, preliminary: true });
    expect(third.build?.coreSteps?.map((x) => [x.games, x.preliminary])).toEqual([
      [105, false],
      [32, false],
      [17, true],
    ]);
    const rec = toItemRecommendation(third, 900)!;
    expect(rec.sample).toMatchObject({ games: 17, preliminary: true });
    expect(rec.coreSteps).toHaveLength(3);
  });

  it('con core de la plantilla no hay muestra (no se inventa una n)', () => {
    const a = run([1055], COMPS.ap(), undefined, 'Yone');
    expect(a.build?.sample).toBeNull();
    expect(a.build?.coreSteps).toBeNull();
  });
});
