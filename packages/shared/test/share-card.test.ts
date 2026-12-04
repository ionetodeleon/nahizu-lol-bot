import { describe, expect, it } from 'vitest';
import { cardModel, type PostGameAnalysis } from '../src';

const analysis = (over: Partial<PostGameAnalysis> = {}): PostGameAnalysis => ({
  gameKey: 'g',
  championName: 'Samira',
  role: 'bottom',
  win: true,
  durationSec: 1860,
  kda: { kills: 12, deaths: 2, assists: 9 },
  metrics: {
    cs10: 80,
    cs10Ref: 70,
    csPerMin: 8.1,
    csPerMinRef: 7.4,
    refLabel: 'x',
    deathsBefore15: 0,
    deathsWithGold: 0,
    lateBuys: 0,
    adherence: 1,
  },
  points: [],
  good: [],
  bad: [],
  learning: [],
  series: [],
  multikill: 0,
  errors: {},
  recommended: [],
  built: [3031, 3036, 3033, 6694, 3026, 3156, 3157],
  ...over,
});

describe('tarjeta de fin de partida', () => {
  it('resultado, KDA, CS/min, duración, puntaje 0–10 y hasta 6 ítems', () => {
    const m = cardModel(analysis());
    expect(m.title).toBe('VICTORIA');
    expect(m.kda).toBe('12 / 2 / 9');
    expect(m.kdaRatio).toBe('10,5 KDA');
    expect(m.stats).toEqual([
      { label: 'CS/min', value: '8.1' },
      { label: 'Duración', value: '31:00' },
    ]);
    expect(m.score).toBeGreaterThan(8);
    expect(m.score).toBeLessThanOrEqual(10);
    expect(m.itemIds).toHaveLength(6);
    expect(m.role).toBe('Inferior');
  });

  it('insignias: pentakill y el resto del perfil; «Partidón» con puntaje alto; máximo 4', () => {
    const m = cardModel(analysis({ multikill: 5 }));
    expect(m.badges[0]).toBe('Pentakill');
    expect(m.badges).toContain('Partidón');
    expect(m.badges.length).toBeLessThanOrEqual(4);
    expect(cardModel(analysis({ multikill: 2 })).badges[0]).toBe('Doble asesinato');
    expect(cardModel(analysis({ multikill: 0 })).badges).not.toContain('Pentakill');
  });

  it('derrota con muchas muertes: sin «Muchas muertes» en una tarjeta para compartir ni insignias de mérito', () => {
    const m = cardModel(analysis({ win: false, kda: { kills: 3, deaths: 11, assists: 2 } }));
    expect(m.title).toBe('DERROTA');
    expect(m.badges).not.toContain('Muchas muertes');
    expect(m.badges).not.toContain('Carry');
    expect(m.score).toBeLessThan(5);
  });

  it('el Riot ID solo va si se pide', () => {
    expect(cardModel(analysis(), { name: 'Yo#LAS' }).name).toBeNull();
    expect(cardModel(analysis(), { showName: true, name: 'Yo#LAS' }).name).toBe('Yo#LAS');
    expect(cardModel(analysis(), { showName: true, name: null }).name).toBeNull();
    expect(cardModel(analysis({ win: null })).title).toBe('Partida terminada');
  });
});
