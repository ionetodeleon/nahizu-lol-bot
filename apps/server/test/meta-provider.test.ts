import { beforeEach, describe, expect, it } from 'vitest';
import type { Champion } from '@lolcoach/shared';
import { openMemoryDb } from '../src/db';
import { resolveChampions } from '../src/meta/champions';
import type { ParticipantRow } from '../src/meta/extract';
import { MetaService } from '../src/meta/provider';
import { MetaStore } from '../src/meta/store';

const row = (o: Partial<ParticipantRow>): ParticipantRow => ({
  championId: 777,
  role: 'MIDDLE',
  win: true,
  runePage: 'p',
  keystone: 8010,
  shards: '1,2,3',
  spells: '4,14',
  boots: 0,
  itemsFinal: [],
  enemyTags: [],
  startItems: null,
  first3: null,
  skillOrder: null,
  skillStart: null,
  ...o,
});
const base = { platform: 'la2', patch: '16.23', queue: 420, duration: 1800, hasTimeline: false };
let store: MetaStore;
let n = 0;
const add = (count: number, wins: number, o: Partial<ParticipantRow>, patch = '16.23') => {
  for (let i = 0; i < count; i++)
    store.insertMatch({ ...base, patch, matchId: `M${n++}` }, [row({ ...o, win: i < wins })]);
};
beforeEach(() => {
  store = new MetaStore(openMemoryDb(), { minSample: 10 });
  n = 0;
});
const svc = (patch = '16.23', now = () => 0) => new MetaService(store, () => patch, now);

describe('MetaService', () => {
  it('sin datos del campeón → null (la app usa solo la heurística)', () => {
    expect(svc().forChampion(777, 'middle')).toBeNull();
    expect(svc().forChampion(null, 'middle')).toBeNull();
  });

  it('con datos: procedencia (parche, partidas, sin fallback) y winrate de ítem condicionado a la composición enemiga', () => {
    add(30, 21, { itemsFinal: [3156], enemyTags: ['ap_heavy'] }); // 70 % de victorias vs AP
    add(20, 8, { itemsFinal: [3031], enemyTags: ['ap_heavy'] }); // 40 %
    store.aggregateAll();
    const m = svc().forChampion(777, 'middle')!;
    expect(m.info).toMatchObject({
      patch: '16.23',
      games: 50,
      fallback: false,
      currentPatch: '16.23',
      currentGames: 50,
      profile: 'standard',
      profileFallback: false,
    });
    const s = m.provider.itemStat(3156, {
      championKey: 777,
      position: 'middle',
      tags: ['ap_heavy'],
    })!;
    expect(s).toMatchObject({ reliable: true, games: 30 });
    expect(s.winrate).toBeCloseTo(0.7, 5);
    expect(s.baseWinrate).toBeCloseTo(0.7, 5); // todas sus partidas eran vs AP: el base coincide
  });

  it('el rasgo enemigo cambia el resultado: el mismo ítem rinde distinto según la composición', () => {
    add(20, 16, { itemsFinal: [3156], enemyTags: ['ap_heavy'] }); // 80 % vs AP
    add(20, 6, { itemsFinal: [3156], enemyTags: ['ad_heavy'] }); // 30 % vs AD
    store.aggregateAll();
    const p = svc().forChampion(777, 'middle')!.provider;
    const vsAp = p.itemStat(3156, { championKey: 777, position: 'middle', tags: ['ap_heavy'] })!;
    const vsAd = p.itemStat(3156, { championKey: 777, position: 'middle', tags: ['ad_heavy'] })!;
    expect(vsAp.winrate).toBeGreaterThan(vsAd.winrate);
    expect(vsAp.baseWinrate).toBeCloseTo(0.55, 5); // winrate base del ítem (22/40)
  });

  it('un rasgo sin datos usa el winrate general del ítem, comparado con el del campeón', () => {
    add(15, 12, { itemsFinal: [3156], enemyTags: ['ap_heavy'] });
    add(15, 3, { itemsFinal: [3031], enemyTags: ['ap_heavy'] });
    store.aggregateAll();
    const s = svc()
      .forChampion(777, 'middle')!
      .provider.itemStat(3156, { championKey: 777, position: 'middle', tags: ['tanky'] })!;
    expect(s.reliable).toBe(true);
    expect(s.winrate).toBeCloseTo(0.8, 5);
    expect(s.baseWinrate).toBeCloseTo(0.5, 5); // 15 de 30 partidas del campeón
  });

  it('muestra insuficiente → reliable:false (el motor la ignora); ítem sin datos → undefined', () => {
    add(30, 15, { itemsFinal: [3031] });
    add(3, 3, { itemsFinal: [3156] });
    store.aggregateAll();
    const p = svc().forChampion(777, 'middle')!.provider;
    expect(p.itemStat(3156, { championKey: 777, position: 'middle', tags: [] })).toMatchObject({
      reliable: false,
      games: 3,
    });
    expect(p.itemStat(9999, { championKey: 777, position: 'middle', tags: [] })).toBeUndefined();
  });

  it('sin muestra del parche actual usa el anterior y lo marca (aviso en la UI)', () => {
    add(40, 20, { itemsFinal: [3031] }, '16.22');
    add(2, 1, { itemsFinal: [3031] }, '16.23');
    store.aggregateAll();
    expect(svc('16.23').forChampion(777, 'middle')!.info).toMatchObject({
      patch: '16.23',
      alsoPatch: '16.22',
      games: 42,
      fallback: true,
      currentPatch: '16.23',
      currentGames: 2,
      profile: 'standard',
      profileFallback: false,
    });
  });

  it('sin posición (custom/bots) usa el rol más jugado del campeón', () => {
    add(30, 15, { role: 'TOP', itemsFinal: [3031] });
    add(10, 5, { role: 'MIDDLE', itemsFinal: [3031] });
    store.aggregateAll();
    expect(svc().forChampion(777, '')!.info.games).toBe(30);
    expect(svc().forChampion(777, 'middle')!.info.games).toBe(10);
  });

  it('cachea por grupo y refresca al vencer el TTL (ve los datos nuevos)', () => {
    let t = 0;
    const s = svc('16.23', () => t);
    add(20, 10, { itemsFinal: [3031] });
    store.aggregateAll();
    expect(s.forChampion(777, 'middle')!.info.games).toBe(20);
    add(20, 10, { itemsFinal: [3031] });
    store.aggregateAll();
    expect(s.forChampion(777, 'middle')!.info.games).toBe(20); // todavía cacheado
    t = 61_000;
    expect(s.forChampion(777, 'middle')!.info.games).toBe(40);
  });
});

describe('resolveChampions', () => {
  const c = (id: string, key: number, name = id): Champion => ({
    id,
    key,
    name,
    title: '',
    tags: [],
    partype: '',
    info: { attack: 0, defense: 0, magic: 0, difficulty: 0 },
    icon: '',
  });
  const champs = [
    c('Yone', 777),
    c('MonkeyKing', 62, 'Wukong'),
    c('KaiSa', 145, "Kai'Sa"),
    c('LeeSin', 64, 'Lee Sin'),
    c('Nunu', 20, 'Nunu y Willump'),
    c('Velkoz', 161, "Vel'Koz"),
  ];

  it('acepta nombre visible, id de Data Dragon, ids numéricos, con tildes/mayúsculas/signos', () => {
    const { keys, unknown } = resolveChampions(
      ['yone', 'Wukong', 'monkeyking', "kai'sa", 'LEE SIN', '777', "Vel'Koz", 'nunu y willump'],
      champs,
    );
    expect([...keys].sort((a, b) => a - b)).toEqual([20, 62, 64, 145, 161, 777]);
    expect(unknown).toEqual([]);
  });

  it('informa los nombres que no reconoce', () => {
    const { keys, unknown } = resolveChampions(['Yone', 'Yonee', 'Zzz'], champs);
    expect([...keys]).toEqual([777]);
    expect(unknown).toEqual(['Yonee', 'Zzz']);
  });
});

describe('MetaService: perfiles', () => {
  const Q = { championKey: 777, tags: [] as never[] } as never;
  const addTo = (profile: 'standard' | 'high_elo', count: number, first3: string) => {
    for (let i = 0; i < count; i++)
      store.insertMatch({ ...base, matchId: `M${n++}` }, [row({ first3, win: i % 2 === 0 })], {
        profiles: [profile],
      });
  };
  const kr = (profile: 'standard' | 'high_elo') =>
    new MetaService(
      store,
      () => '16.23',
      Date.now,
      () => profile,
    );

  it('usa el perfil elegido y avisa cuando cae al otro por falta de datos', () => {
    addTo('standard', 30, '3071>3047>3053');
    store.aggregateAll();
    expect(kr('standard').forChampion(777, 'middle')!.info).toMatchObject({
      profile: 'standard',
      profileName: 'Builds (estándar)',
      profileFallback: false,
      others: [],
    });
    // Pidió High elo pero no hay datos de alto elo para este campeón: usa el estándar y lo marca.
    expect(kr('high_elo').forChampion(777, 'middle')!.info).toMatchObject({
      profile: 'standard',
      profileFallback: true,
    });
  });

  it('con los dos perfiles: cada uno usa lo suyo y avisa si el core del otro es distinto', () => {
    addTo('standard', 30, '3071>3047>3053');
    addTo('high_elo', 30, '3031>3036>3033');
    store.aggregateAll();
    const std = kr('standard').forChampion(777, 'middle')!;
    const high = kr('high_elo').forChampion(777, 'middle')!;
    expect(std.info.profile).toBe('standard');
    expect(high.info).toMatchObject({ profile: 'high_elo', profileName: 'High elo' });
    expect(std.info.others[0]).toMatchObject({ profile: 'high_elo', games: 30 });
    expect(std.info.others[0]!.coreDiffers).toBe(true);
    expect(std.provider.coreBuild!(Q)!.ids[0]).toBe(3071);
    expect(high.provider.coreBuild!(Q)!.ids[0]).toBe(3031);
  });

  it('la etiqueta con la liga viene de lo que guardó quien recolectó o descargó', () => {
    addTo('standard', 30, '3071>3047>3053');
    store.aggregateAll();
    expect(kr('standard').labelOf('standard')).toBe('Builds (estándar)');
    store.kvSet('meta_label:standard', 'Builds (estándar) · Esmeralda+');
    expect(kr('standard').forChampion(777, 'middle')!.info.profileLabel).toBe(
      'Builds (estándar) · Esmeralda+',
    );
  });
});

describe('MetaService: botas con muestra chica', () => {
  const Q = { championKey: 777, tags: [] as never[] } as never;
  const addB = (profile: 'standard' | 'high_elo', count: number, boots: number) => {
    for (let i = 0; i < count; i++)
      store.insertMatch({ ...base, matchId: `M${n++}` }, [row({ boots, win: i % 2 === 0 })], {
        profiles: [profile],
      });
  };
  const boots = () => {
    store.aggregateAll();
    return new MetaService(
      store,
      () => '16.23',
      Date.now,
      () => 'standard',
    ).forChampion(777, 'middle')!.provider.bootsDefault!(Q);
  };

  it('propias con muestra (≥ mínimo): fiables', () => {
    addB('standard', 12, 3006);
    addB('high_elo', 20, 3020);
    expect(boots()).toMatchObject({ id: 3006, reliable: true, source: 'own' });
  });

  it('la más COMPRADA gana aunque otra con menos partidas tenga mejor win rate (caso Ezreal)', () => {
    // 3158: 40 partidas, 40 % de victorias · 3008: 32 partidas, 100 %: con Wilson ganaba la 3008
    for (let i = 0; i < 40; i++)
      store.insertMatch({ ...base, matchId: `M${n++}` }, [row({ boots: 3158, win: i < 16 })], {
        profiles: ['standard'],
      });
    for (let i = 0; i < 32; i++)
      store.insertMatch({ ...base, matchId: `M${n++}` }, [row({ boots: 3008, win: true })], {
        profiles: ['standard'],
      });
    expect(boots()).toMatchObject({ id: 3158, source: 'own', reliable: true });
  });

  it('propias chicas pero ≥ 5: se usan primero, como muestra chica', () => {
    addB('standard', 12, 0);
    addB('standard', 6, 3006);
    addB('high_elo', 20, 3020);
    expect(boots()).toMatchObject({ id: 3006, reliable: false, source: 'own', games: 6 });
  });

  it('casi sin propias: se toman las del perfil High elo', () => {
    addB('standard', 30, 0);
    addB('standard', 2, 3006);
    addB('high_elo', 20, 3020);
    expect(boots()).toMatchObject({ id: 3020, reliable: false, source: 'high_elo' });
  });

  it('sin propias ni High elo: nada (el motor usa la plantilla por clase)', () => {
    addB('standard', 30, 0);
    expect(boots()).toBeUndefined();
  });
});

describe('MetaService: respaldo cuando el estándar no tiene muestra', () => {
  it('sin muestra del estándar para este campeón y rol, usa High elo y lo avisa (profileFallback)', () => {
    const k = (n: number, profile: 'standard' | 'high_elo') => {
      for (let i = 0; i < n; i++)
        store.insertMatch(
          { ...base, matchId: `R${profile}${i}` },
          [row({ first3: '3031>3036>3033', win: i % 2 === 0 })],
          { profiles: [profile] },
        );
    };
    k(5, 'standard'); // muy poca muestra (mínimo 10)
    k(40, 'high_elo');
    store.aggregateAll();
    const svc = new MetaService(
      store,
      () => '16.23',
      Date.now,
      () => 'standard',
    );
    const r = svc.forChampion(777, 'middle')!;
    expect(r.info).toMatchObject({
      profile: 'high_elo',
      profileName: 'High elo',
      profileFallback: true,
    });
    expect(r.info.games).toBe(40);
    // En cuanto el estándar tiene muestra suficiente, vuelve a usarlo.
    k(30, 'standard');
    store.aggregateAll();
    const again = new MetaService(
      store,
      () => '16.23',
      Date.now,
      () => 'standard',
    ).forChampion(777, 'middle')!;
    expect(again.info).toMatchObject({ profile: 'standard', profileFallback: false });
  });

  describe('modos de juego', () => {
    const insert = (n: number, profile: 'standard' | 'aram', role: string, tag: string) => {
      for (let i = 0; i < n; i++)
        store.insertMatch(
          { ...base, matchId: `${tag}${i}`, queue: profile === 'aram' ? 450 : 420 },
          [row({ role, first3: '3031>3036>3033', win: i % 2 === 0 })],
          { profiles: [profile] },
        );
    };
    const make = () =>
      new MetaService(
        store,
        () => '16.23',
        Date.now,
        () => 'standard',
      );

    it('en ARAM usa la meta de ARAM (rol ALL), sin interruptor de perfiles ni aviso', () => {
      insert(40, 'standard', 'MIDDLE', 'S');
      insert(35, 'aram', 'ALL', 'A');
      store.aggregateAll();
      const r = make().forChampion(777, '', 'ARAM')!;
      expect(r.info).toMatchObject({
        profile: 'aram',
        mode: 'aram',
        games: 35,
        modeNotice: null,
        profileFallback: false,
        others: [],
      });
      expect(make().progressFor(777, '', 'ARAM')?.games).toBe(35);
    });

    it('sin muestra de ARAM de este campeón, muestra la build de la Grieta con el aviso', () => {
      insert(40, 'standard', 'MIDDLE', 'S');
      insert(4, 'aram', 'ALL', 'A'); // por debajo de la muestra mínima (10)
      store.aggregateAll();
      const r = make().forChampion(777, '', 'ARAM')!;
      expect(r.info).toMatchObject({
        profile: 'standard',
        mode: 'standard',
        modeNotice: 'Build de la Grieta (no hay datos de este modo)',
      });
    });

    it('Arena y herramienta de práctica muestran la build de la Grieta, cada una con su aviso; la Grieta no avisa nada', () => {
      insert(40, 'standard', 'MIDDLE', 'S');
      store.aggregateAll();
      expect(make().forChampion(777, 'middle', 'CHERRY')!.info.modeNotice).toMatch(/Arena/);
      expect(make().forChampion(777, '', 'PRACTICETOOL')!.info.modeNotice).toMatch(/práctica/);
      expect(make().forChampion(777, 'middle', 'CLASSIC')!.info.modeNotice).toBeNull();
    });
  });
});
