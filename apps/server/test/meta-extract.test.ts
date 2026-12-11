import { describe, expect, it } from 'vitest';
import { CHAMPION_MAP, INDEX } from '../../../packages/shared/test/helpers/catalog';
import {
  starterBase,
  enemyTags,
  finalBoots,
  finalLegendaries,
  participantRow,
  runePageKey,
  spellsKey,
  summarizeTimeline,
} from '../src/meta/extract';
import { apMatch, ev, mkTimeline, part } from './helpers/meta-fixtures';

const yone = { key: 777, id: 'Yone' };

describe('runas y hechizos', () => {
  it('la clave de la página incluye estilo, 4 runas en orden, estilo secundario, 2 runas y 3 fragmentos', () => {
    const k = runePageKey(part({ id: 3, team: 100, champ: yone }));
    expect(k).toEqual({
      key: '8000:8010,9111,9104,8299|8200:8210,8226|5005,5008,5011',
      keystone: 8010,
      shards: '5005,5008,5011',
    });
  });

  it('el orden de las 2 runas secundarias no cambia la página (se normaliza)', () => {
    const a = runePageKey(part({ id: 3, team: 100, champ: yone, sub: [8226, 8210] })).key;
    const b = runePageKey(part({ id: 3, team: 100, champ: yone, sub: [8210, 8226] })).key;
    expect(a).toBe(b);
  });

  it('otro fragmento = otra página', () => {
    const a = runePageKey(part({ id: 3, team: 100, champ: yone })).key;
    const b = runePageKey(part({ id: 3, team: 100, champ: yone, shards: [5008, 5008, 5011] })).key;
    expect(a).not.toBe(b);
  });

  it('los hechizos se ordenan (Destello en D o en F es lo mismo para la meta)', () => {
    expect(spellsKey(part({ id: 1, team: 100, champ: yone, spells: [14, 4] }))).toBe('4,14');
    expect(spellsKey(part({ id: 1, team: 100, champ: yone, spells: [4, 14] }))).toBe('4,14');
  });
});

describe('ítems finales', () => {
  it('legendarios: normaliza mejoras de Ornn, ignora consumibles/componentes/trinket y variantes de otros modos', () => {
    const p = part({
      id: 3,
      team: 100,
      champ: yone,
      items: [323089, 3031, 2003, 1036, 3047, 663039],
    });
    expect(finalLegendaries(p, INDEX)).toEqual([3031, 3089]);
  });

  it('botas: de nivel 2+, y una mejora gratuita de evento se lleva a sus botas base', () => {
    expect(finalBoots(part({ id: 3, team: 100, champ: yone, items: [3031, 3047] }), INDEX)).toBe(
      3047,
    );
    expect(finalBoots(part({ id: 3, team: 100, champ: yone, items: [3174] }), INDEX)).toBe(3047);
    expect(finalBoots(part({ id: 3, team: 100, champ: yone, items: [1001] }), INDEX)).toBe(0); // botas básicas no cuentan
    expect(finalBoots(part({ id: 3, team: 100, champ: yone, items: [3031] }), INDEX)).toBe(0);
  });
});

describe('iniciales de apoyo y jungla', () => {
  it('la cadena de apoyo y las crías variantes cuentan como su ítem base', () => {
    for (const id of [3865, 3866, 3867, 3869, 3870, 3871, 3876, 3877])
      expect(starterBase(id)).toBe(3865);
    expect(starterBase(1105)).toBe(1103);
    expect(starterBase(1106)).toBe(1102);
    expect(starterBase(1107)).toBe(1101);
    expect(starterBase(1101)).toBe(1101);
    expect(starterBase(2003)).toBe(2003);
  });

  it('un apoyo ya evolucionado en el primer minuto o más tarde sigue contando el Mapamundi', () => {
    const early = mkTimeline([
      ev.buy(3, 3871, 5_000),
      ev.buy(3, 2003, 6_000),
      ev.buy(3, 2003, 7_000),
    ]);
    expect(summarizeTimeline(early, 3, INDEX).startItems).toBe('2003,2003,3865');
    // Sin compra visible en el primer minuto, pero el ítem evolucionó después (ya no está el base).
    const late = mkTimeline([
      ev.buy(3, 2003, 6_000),
      { type: 'ITEM_DESTROYED', participantId: 3, itemId: 3865, timestamp: 400_000 },
      ev.buy(3, 3866, 400_000),
    ]);
    expect(summarizeTimeline(late, 3, INDEX).startItems).toBe('2003,3865');
    // Un jugador que nunca tocó la cadena no recibe el Mapamundi.
    expect(summarizeTimeline(mkTimeline([ev.buy(3, 2003, 6_000)]), 3, INDEX).startItems).toBe(
      '2003',
    );
  });

  it('cría de jungla variante cuenta como la base', () => {
    expect(
      summarizeTimeline(mkTimeline([ev.buy(3, 1106, 4_000), ev.buy(3, 2003, 5_000)]), 3, INDEX)
        .startItems,
    ).toBe('1102,2003');
  });
});

describe('botas por timeline (respaldo)', () => {
  it('toma las botas de nivel 2+ compradas aunque no estén en el inventario final', () => {
    const T2 = mkTimeline([
      ev.buy(3, 1001, 300_000),
      ev.buy(3, 3047, 400_000),
      ev.buy(3, 3031, 600_000),
    ]);
    expect(summarizeTimeline(T2, 3, INDEX).boots).toBe(3047);
    expect(summarizeTimeline(mkTimeline([ev.buy(3, 1001, 300_000)]), 3, INDEX).boots).toBe(0);
  });

  it('el core solo cuenta legendarios: nunca componentes ni botas', () => {
    const T3 = mkTimeline([
      ev.buy(3, 1036, 8_000),
      ev.buy(3, 3047, 300_000),
      ev.buy(3, 3340, 310_000),
      ev.buy(3, 3031, 600_000),
    ]);
    expect(summarizeTimeline(T3, 3, INDEX).first3).toBe('3031');
  });
});

describe('timeline de un participante', () => {
  const T = mkTimeline([
    // iniciales (≤ 60 s): Doran's, poción, centinela; y una compra tardía
    ev.buy(3, 1036, 8_000),
    ev.buy(3, 2003, 9_000),
    ev.buy(3, 3340, 9_500),
    ev.buy(3, 1001, 90_000),
    // legendarios: Zerk no es legendario; IE, luego Maw, y un Rabadon que se deshace
    ev.buy(3, 3031, 600_000),
    ev.buy(3, 3089, 700_000),
    ev.undo(3, 3089, 701_000),
    ev.buy(3, 3156, 900_000),
    ev.buy(3, 3031, 950_000),
    // otro jugador (no debe mezclarse)
    ev.buy(4, 3143, 500_000),
    // habilidades: Q llega a nivel 5 en la 10.ª subida y E en la 13.ª (la R no cuenta para el maxeo)
    ...[1, 3, 2, 1, 3, 4, 1, 3, 1, 1, 4, 3, 3, 2, 2].map((slot, i) =>
      ev.skill(3, slot, 1000 + i * 1000),
    ),
  ]);

  it('ítems iniciales: solo los primeros 60 s, sin el amuleto', () => {
    expect(summarizeTimeline(T, 3, INDEX).startItems).toBe('1036,2003');
  });

  it('orden de legendarios: sin repetidos ni compras deshechas', () => {
    expect(summarizeTimeline(T, 3, INDEX).first3).toBe('3031>3156');
  });

  it('orden de habilidades: quién llega primero a nivel 5, y los 3 primeros niveles', () => {
    const s = summarizeTimeline(T, 3, INDEX);
    expect(s.skillStart).toBe('QEW');
    expect(s.skillOrder).toBe('Q>E>W'); // Q llega a 5 antes que E; W queda en 3 puntos
  });

  it('sin eventos del participante → todo vacío', () => {
    expect(summarizeTimeline(T, 9, INDEX)).toEqual({
      startItems: '',
      boots: 0,
      first3: '',
      skillOrder: '',
      skillStart: '',
      skillSeq: '',
    });
  });

  it('un ITEM_UNDO de un ítem que no se compró no rompe nada', () => {
    const t = mkTimeline([ev.undo(3, 3031, 5), ev.buy(3, 3031, 10)]);
    expect(summarizeTimeline(t, 3, INDEX).first3).toBe('3031');
  });
});

describe('composición enemiga y fila del participante', () => {
  it('contra un equipo de magos las etiquetas incluyen ap_heavy (mismo motor que en vivo)', () => {
    const m = apMatch('LA2_1');
    expect(enemyTags(m, 100, CHAMPION_MAP, INDEX)).toContain('ap_heavy');
    expect(enemyTags(m, 200, CHAMPION_MAP, INDEX)).not.toContain('ap_heavy'); // los azules tienen más AD que AP
  });

  it('arma la fila completa (con y sin timeline) y cachea las etiquetas por equipo', () => {
    const m = apMatch('LA2_1');
    const me = m.info.participants.find((p) => p.participantId === 3)!;
    const tagsByTeam = new Map();
    const sin = participantRow(m, me, { champions: CHAMPION_MAP, items: INDEX, tagsByTeam });
    expect(sin).toMatchObject({
      championId: 777,
      role: 'MIDDLE',
      win: true,
      keystone: 8010,
      spells: '4,14',
      boots: 3006,
      itemsFinal: [3031, 3156],
      startItems: null,
      first3: null,
      skillOrder: null,
    });
    expect(sin.enemyTags).toContain('ap_heavy');
    expect(tagsByTeam.has(100)).toBe(true);
    const con = participantRow(m, me, {
      champions: CHAMPION_MAP,
      items: INDEX,
      tagsByTeam,
      timeline: mkTimeline([ev.buy(3, 1036, 5_000), ev.buy(3, 3031, 600_000)]),
    });
    expect(con).toMatchObject({ startItems: '1036', first3: '3031' });
  });
});
