import { describe, expect, it } from 'vitest';
import {
  laneOpponentOf,
  nextPeak,
  peakEvents,
  powerOf,
  powerWindow,
  teamInPeak,
  viewOf,
  type PowerView,
} from '../src';
import { CHAMPS as C, INDEX, player, snapshot } from './helpers/catalog';

const lookup = (id: number) => INDEX.get(id);
const v = (o: Partial<PowerView> = {}): PowerView => ({
  name: 'X#1',
  championName: 'Yone',
  side: 'ally',
  level: 6,
  completed: 1,
  itemGold: 3000,
  kills: 0,
  deaths: 0,
  position: 'middle',
  ...o,
});

describe('modelo de poder', () => {
  it('suma nivel, salto de la definitiva (6/11/16), oro en ítems completos y saldo del marcador', () => {
    expect(powerOf({ level: 5, itemGold: 0, kills: 0, deaths: 0 })).toBe(5);
    expect(powerOf({ level: 6, itemGold: 0, kills: 0, deaths: 0 })).toBe(7.5); // 6 + 1,5 por la R
    expect(powerOf({ level: 11, itemGold: 3000, kills: 0, deaths: 0 })).toBe(11 + 2.5 + 2);
    expect(powerOf({ level: 6, itemGold: 0, kills: 9, deaths: 0 })).toBe(7.5 + 1.5); // el saldo tope es ±1,5
    expect(powerOf({ level: 6, itemGold: 0, kills: 0, deaths: 9 })).toBe(7.5 - 1.5);
  });

  it('cuenta ítems completos y botas desde Data Dragon (los componentes no cuentan)', () => {
    const p = player({ champ: C.Yone!, ids: [3157, 3111, 1029, 2003] });
    const view = viewOf(p, 'ORDER', lookup);
    expect(view.completed).toBe(1); // Zhonya
    expect(view.itemGold).toBe(INDEX.get(3157)!.goldTotal + INDEX.get(3111)!.goldTotal);
  });

  it('estados con histéresis: no oscila alrededor del umbral', () => {
    const mine = v({ level: 8, completed: 1, itemGold: 3000 });
    const ahead = (d: number) => v({ level: 8 - d, completed: 1, itemGold: 3000 });
    // Entra a «tradeá» con 2 niveles de ventaja.
    expect(powerWindow(mine, ahead(2), 0, 600, null).state).toBe('trade');
    expect(powerWindow(mine, ahead(1), 0, 600, null).state).toBe('even');
    // Una vez en «tradeá» se queda hasta bajar de 1.
    const w1 = powerWindow(mine, ahead(1.5), 0, 600, 'trade');
    expect(w1.state).toBe('trade');
    expect(powerWindow(mine, ahead(0.5), 0, 600, 'trade').state).toBe('even');
    // «Jugá seguro» simétrico.
    expect(powerWindow(ahead(2), mine, 0, 600, null).state).toBe('safe');
    expect(powerWindow(ahead(1.5), mine, 0, 600, 'safe').state).toBe('safe');
    expect(powerWindow(ahead(0.5), mine, 0, 600, 'safe').state).toBe('even');
  });

  it('el motivo cita el factor visible que más pesa', () => {
    const w = powerWindow(
      v({ level: 6, completed: 1 }),
      v({ championName: 'Syndra', level: 8, completed: 1 }),
      0,
      600,
      null,
    );
    expect(w.reason).toBe('Syndra va 2 niveles arriba.');
    expect(powerWindow(v(), v({ championName: 'Syndra' }), 0, 600, null).reason).toMatch(/parejos/);
    const items = powerWindow(
      v({ completed: 3, itemGold: 9000 }),
      v({ championName: 'Syndra', completed: 1 }),
      0,
      900,
      null,
    );
    expect(items.reason).toBe('Tenés 2 ítems completos más.');
  });

  it('próximo pico propio y del rival, con estimación en minutos para ítems', () => {
    const me = v({ championName: 'Yone', level: 7, completed: 1, itemGold: 3000 }); // picos: nivel 6, 11; ítems 2, 3
    const p = nextPeak(me, 2500, 900)!;
    expect(p.text).toBe('segundo ítem');
    expect(p.etaMin).toBeGreaterThanOrEqual(15); // ya pasaron 15 min: estima más adelante
    const pk = nextPeak(
      v({ championName: 'Pyke', level: 4, completed: 0, itemGold: 0 }),
      null,
      200,
    )!;
    expect(pk.text).toBe('nivel 6');
    expect(pk.etaMin).toBeNull();
    expect(nextPeak(v({ championName: 'Pyke', level: 18, completed: 5 }), null, 2000)).toBeNull();
  });

  it('rival de línea: misma posición en el otro equipo; sin posición no hay ventana', () => {
    const s = snapshot(player({ champ: C.Yone!, position: 'middle' }), [
      player({ champ: C.Syndra!, position: 'middle' }),
      player({ champ: C.Zed!, position: 'top' }),
    ]);
    const me = s.players.find((p) => p.isActive)!;
    expect(laneOpponentOf(s, me)?.championName).toBe('Syndra');
    expect(laneOpponentOf(s, { ...me, position: '' })).toBeNull();
  });
});

describe('picos de poder de todos', () => {
  it('detecta los niveles y la cantidad de ítems de la tabla al cruzarlos', () => {
    const before = [v({ name: 'Z#1', championName: 'Zed', side: 'enemy', level: 5, completed: 0 })];
    const now = [
      v({ name: 'Z#1', championName: 'Zed', side: 'enemy', level: 6, completed: 1, kills: 3 }),
    ];
    const ev = peakEvents(before, now, 600, 'Z#1');
    expect(ev.map((e) => e.text)).toEqual(['Zed llegó al nivel 6', 'Zed completó su primer ítem']);
    expect(ev[0]).toMatchObject({ tone: 'bad', side: 'enemy' });
    // No repite si ya estaba ahí.
    expect(peakEvents(now, now, 700, 'Z#1')).toEqual([]);
    expect(peakEvents(null, now, 700, null)).toEqual([]);
  });

  it('aliados en verde, enemigos que no te afectan en gris, y nunca más de tres a la vez', () => {
    const mk = (side: 'ally' | 'enemy', name: string) =>
      v({ name, championName: 'Zed', side, level: 5, completed: 0 });
    const prev = [mk('ally', 'A#1'), mk('enemy', 'E#1')];
    const now = prev.map((x) => ({ ...x, level: 6, completed: 1 }));
    const ev = peakEvents(prev, now, 600, null);
    expect(ev.find((e) => e.player === 'A#1')!.tone).toBe('good');
    expect(ev.find((e) => e.player === 'E#1')!.tone).toBe('info');
    const many = Array.from({ length: 5 }, (_, i) => mk('ally', `A${i}#1`));
    expect(
      peakEvents(
        many,
        many.map((x) => ({ ...x, level: 6, completed: 1 })),
        600,
        null,
      ),
    ).toHaveLength(3);
  });

  it('«tu equipo está en su pico» con al menos tres aliados', () => {
    const peak = (i: number) => v({ name: `A${i}`, championName: 'Zed', level: 6, completed: 1 });
    expect(teamInPeak([peak(1), peak(2), peak(3)])).toBe(true);
    expect(teamInPeak([peak(1), peak(2)])).toBe(false);
    expect(
      teamInPeak([
        peak(1),
        peak(2),
        v({ name: 'E', side: 'enemy', championName: 'Zed', level: 6, completed: 1 }),
      ]),
    ).toBe(false);
  });
});
