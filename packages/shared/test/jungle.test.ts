import { describe, expect, it } from 'vitest';
import { JUNGLE_CAMPS, campAt, jungleRoute, routeKey, sideOf, toMap, type JgFrame } from '../src';

const camp = (side: 'blue' | 'red', id: string) =>
  JUNGLE_CAMPS.camps[side].find((c) => c.id === id)!;
/** Un cuadro por minuto con la posición y el conteo de monstruos del jungla (participante 2). */
const frame = (
  minute: number,
  at: { x: number; y: number },
  killed: number,
  events: JgFrame['events'] = [],
): JgFrame => ({
  timestamp: minute * 60_000,
  participantFrames: {
    '2': { position: at, jungleMinionsKilled: killed },
    '1': { position: { x: 0, y: 0 }, jungleMinionsKilled: 99 },
  },
  events,
});

describe('rutas de jungla', () => {
  it('lado por equipo y campamento más cercano dentro del radio', () => {
    expect(sideOf(100)).toBe('blue');
    expect(sideOf('CHAOS')).toBe('red');
    const b = camp('blue', 'blue');
    expect(campAt('blue', b.x + 300, b.y - 200)?.id).toBe('blue');
    expect(campAt('blue', 7400, 7400)).toBeNull(); // el medio de la jungla no es ningún campamento
    expect(campAt('red', camp('red', 'krugs').x, camp('red', 'krugs').y)?.id).toBe('krugs');
  });

  it('la ruta sale de los minutos donde subió el conteo y se queda con el campamento más cercano; deduplica consecutivos', () => {
    const f = [
      frame(1, camp('blue', 'blue'), 3),
      frame(2, camp('blue', 'gromp'), 6),
      frame(3, camp('blue', 'gromp'), 8), // sigue en Gromp: no se repite
      frame(4, camp('blue', 'wolves'), 11),
      frame(5, camp('blue', 'raptors'), 14),
    ];
    const r = jungleRoute(f, 2, 'blue')!;
    expect(r.route).toEqual(['blue', 'gromp', 'wolves', 'raptors']);
    expect(routeKey('blue', r.route)).toBe('blue:blue>gromp>wolves>raptors');
    expect(r.firstMin).toBeNull();
  });

  it('primer gank (asesinato o asistencia propios antes del 8) y primer cangrejo: se queda con el primero', () => {
    const f = [
      frame(1, camp('blue', 'blue'), 3),
      frame(2, camp('blue', 'gromp'), 6),
      frame(3, camp('blue', 'wolves'), 9),
      frame(4, camp('blue', 'scuttle_top'), 10, [
        {
          type: 'CHAMPION_KILL',
          timestamp: 5 * 60_000 + 3000,
          killerId: 7,
          assistingParticipantIds: [2],
        },
      ]),
    ];
    expect(jungleRoute(f, 2, 'blue')!.firstMin).toBe(4); // cangrejo en el 4, gank en el 5
    // Un gank del equipo en el que no participó no cuenta.
    const sin = [
      f[0]!,
      f[1]!,
      f[2]!,
      {
        ...f[3]!,
        events: [
          {
            type: 'CHAMPION_KILL',
            timestamp: 5 * 60_000,
            killerId: 7,
            assistingParticipantIds: [3],
          },
        ],
      },
    ];
    expect(jungleRoute(sin, 2, 'blue')!.route.at(-1)).toBe('scuttle_top');
  });

  it('sin ruta reconocible (menos de 2 campamentos) no devuelve nada', () => {
    expect(jungleRoute([frame(1, camp('blue', 'blue'), 3)], 2, 'blue')).toBeNull();
    expect(
      jungleRoute(
        [frame(1, { x: 7400, y: 7400 }, 3), frame(2, { x: 7400, y: 7400 }, 6)],
        2,
        'blue',
      ),
    ).toBeNull();
    expect(jungleRoute([], 2, 'red')).toBeNull();
  });

  it('el minimapa invierte Y (arriba = norte)', () => {
    expect(toMap(0, 0)).toEqual({ x: 0, y: 1 });
    expect(toMap(14870, 14870)).toEqual({ x: 1, y: 0 });
  });
});
