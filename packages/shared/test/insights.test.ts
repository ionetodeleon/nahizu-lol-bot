import { describe, expect, it } from 'vitest';
import { insightSummary, lobbyInsights, type ScoutedPlayer } from '../src';

const p = (over: Partial<ScoutedPlayer> = {}): ScoutedPlayer => ({
  name: 'Jugador#LAS',
  side: 'enemy',
  position: 'middle',
  championId: 103,
  championName: 'Ahri',
  status: 'done',
  error: null,
  rank: null,
  mastery: null,
  recent: null,
  tags: [],
  ...over,
});
const recent = (o: Partial<NonNullable<ScoutedPlayer['recent']>> = {}) => ({
  games: 8,
  wins: 4,
  onChampion: 2,
  results: [true, false, true, false, true, false, true, false],
  roles: {},
  ...o,
});

describe('insights del lobby', () => {
  it('un jugador común no genera nada (no se inventa)', () => {
    expect(lobbyInsights([p({ recent: recent() })])).toEqual([]);
  });

  it('OTP: aliado = buena noticia; rival = ojo; con el dato que lo respalda', () => {
    const tag = [
      { id: 'otp' as const, label: 'OTP', detail: '7 de sus últimas 10 partidas con Lee Sin' },
    ];
    const [a] = lobbyInsights([
      p({ side: 'ally', position: 'jungle', championName: 'Lee Sin', tags: tag }),
    ]);
    expect(a).toMatchObject({ side: 'ally', tone: 'good', kind: 'otp' });
    expect(a!.text).toBe('Tu jungla es OTP de Lee Sin (7 de sus últimas 10 partidas con Lee Sin).');
    const [e] = lobbyInsights([p({ tags: tag })]);
    expect(e).toMatchObject({ side: 'enemy', tone: 'watch' });
    expect(e!.text).toMatch(/^El mid enemigo es OTP/);
  });

  it('autofill: fuera de su posición en muy pocas de sus últimas partidas (y solo con muestra suficiente)', () => {
    const off = lobbyInsights([
      p({
        side: 'ally',
        position: 'top',
        recent: recent({ roles: { MIDDLE: 6, JUNGLE: 1, TOP: 1 } }),
      }),
    ]);
    expect(off[0]).toMatchObject({ kind: 'autofill', tone: 'watch' });
    expect(off[0]!.text).toBe(
      'Tu top está fuera de su posición habitual (1 de sus últimas 8 partidas ahí): probable autofill.',
    );
    expect(
      lobbyInsights([p({ position: 'top', recent: recent({ games: 4, roles: { MIDDLE: 4 } }) })]),
    ).toEqual([]); // muestra chica
    expect(
      lobbyInsights([p({ position: 'top', recent: recent({ roles: { TOP: 5, MIDDLE: 3 } }) })]),
    ).toEqual([]); // juega ahí seguido
  });

  it('rachas: derrotas (5+) de cualquiera y victorias (4+) solo del rival; sin tono ofensivo', () => {
    const losing = recent({ results: [false, false, false, false, false, true] });
    const ally = lobbyInsights([p({ side: 'ally', position: 'bottom', recent: losing })]);
    expect(ally[0]!.text).toBe('Tu ADC viene con 5 derrotas seguidas.');
    expect(ally[0]!.tone).toBe('info');
    const winning = recent({ results: [true, true, true, true, false] });
    expect(lobbyInsights([p({ position: 'bottom', recent: winning })])[0]!.text).toBe(
      'El ADC enemigo viene con 4 victorias seguidas.',
    );
    expect(lobbyInsights([p({ side: 'ally', recent: winning })])).toEqual([]);
    expect(
      lobbyInsights([p({ recent: recent({ results: [false, false, false, false, true] }) })]),
    ).toEqual([]);
  });

  it('primera vez con el campeón y smurf; máximo 4 por equipo y resumen de 2 líneas', () => {
    const first = [{ id: 'first_time' as const, label: 'Primera vez', detail: 'sin maestría' }];
    const smurf = [
      { id: 'smurf' as const, label: 'Smurf probable', detail: '70 % en 20 partidas' },
    ];
    const i = lobbyInsights([p({ tags: first }), p({ name: 'B#1', position: 'top', tags: smurf })]);
    expect(i.map((x) => x.kind)).toEqual(['smurf', 'first_time']); // lo más importante primero
    const many = Array.from({ length: 6 }, (_, k) => p({ name: `P${k}#1`, tags: first }));
    expect(lobbyInsights(many)).toHaveLength(4);
    const ally = lobbyInsights([
      p({ side: 'ally', position: 'jungle', tags: smurf }),
      p({ tags: first }),
    ]);
    expect(insightSummary(ally)).toHaveLength(2);
    expect(insightSummary([])).toEqual([]);
  });
});
