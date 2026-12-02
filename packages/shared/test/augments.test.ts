import { describe, expect, it } from 'vitest';
import {
  augmentProfileForMode,
  augmentTier,
  buildAugmentRows,
  rankOffered,
  readLiveAugments,
  searchAugments,
  type AugmentInfo,
} from '../src';

const cat = new Map<number, AugmentInfo>([
  [1, { id: 1, name: 'Mente de Colmena', description: '', rarity: 'gold' }],
  [2, { id: 2, name: 'Ráfaga de Éter', description: '', rarity: 'silver' }],
  [3, { id: 3, name: 'Última Palabra', description: '', rarity: 'prismatic' }],
  [4, { id: 4, name: 'Escudo Fantasma', description: '', rarity: 'silver' }],
]);
const o = { total: 200, baseline: 0.5, minSample: 30 };

describe('aumentos', () => {
  it('mapea el modo de la Live API', () => {
    expect(augmentProfileForMode('CHERRY')).toBe('arena');
    expect(augmentProfileForMode('KIWI')).toBe('mayhem');
    expect(augmentProfileForMode('CLASSIC')).toBeNull();
  });

  it('tier con winrate suavizado: una muestra chica no llega a S', () => {
    expect(augmentTier(40, 50, 0.5)).toBe('S'); // 80 % con 50 partidas
    expect(augmentTier(25, 50, 0.5)).toBe('B');
    expect(augmentTier(15, 50, 0.5)).toBe('C');
  });

  it('ordena por winrate suavizado y deja la muestra chica al final con su n', () => {
    const rows = buildAugmentRows(
      [
        { id: 2, games: 60, wins: 36 },
        { id: 1, games: 80, wins: 56 },
        { id: 3, games: 4, wins: 4 },
      ],
      cat,
      o,
    );
    expect(rows.map((r) => r.id)).toEqual([1, 2, 3]);
    expect(rows[0]).toMatchObject({
      name: 'Mente de Colmena',
      games: 80,
      pickrate: 0.4,
      tier: 'S',
    });
    expect(rows[2]?.preliminary).toBe(true);
    expect(rows[2]?.tier).toBe('B'); // 4 de 4: con muestra chica nunca pasa de B
  });

  it('un id fuera del catálogo no rompe: «Aumento 99»', () => {
    const rows = buildAugmentRows([{ id: 99, games: 40, wins: 20 }], cat, o);
    expect(rows[0]?.name).toBe('Aumento 99');
  });

  it('rankOffered marca UNA recomendada (la mejor con muestra y tier A/S) y nunca inventa', () => {
    const rows = buildAugmentRows(
      [
        { id: 1, games: 80, wins: 56 },
        { id: 2, games: 60, wins: 36 },
        { id: 4, games: 50, wins: 20 },
      ],
      cat,
      o,
    );
    const r = rankOffered([4, 2, 1], rows);
    expect(r.options.map((x) => x.id)).toEqual([1, 2, 4]);
    expect(r.options.filter((x) => x.recommended).map((x) => x.id)).toEqual([1]);
    // Ninguna destaca → ninguna recomendada.
    const flat = buildAugmentRows(
      [
        { id: 2, games: 60, wins: 30 },
        { id: 4, games: 60, wins: 29 },
      ],
      cat,
      o,
    );
    expect(rankOffered([2, 4], flat).options.some((x) => x.recommended)).toBe(false);
    // Opción sin datos del campeón: aparte.
    expect(rankOffered([1, 77], rows).unknown).toEqual([77]);
  });

  it('el buscador ignora acentos y mayúsculas', () => {
    const rows = buildAugmentRows(
      [
        { id: 2, games: 60, wins: 36 },
        { id: 3, games: 40, wins: 20 },
      ],
      cat,
      o,
    );
    expect(searchAugments(rows, 'rafaga').map((r) => r.id)).toEqual([2]);
    expect(searchAugments(rows, 'ULTIMA pal').map((r) => r.id)).toEqual([3]);
    expect(searchAugments(rows, '').length).toBe(2);
    expect(searchAugments(rows, 'zzz')).toEqual([]);
  });
});

describe('readLiveAugments', () => {
  it('sin claves de aumentos devuelve undefined (no inventa)', () => {
    expect(readLiveAugments({ level: 3, championStats: {} })).toBeUndefined();
    expect(readLiveAugments(null)).toBeUndefined();
  });
  it('elegidos y ofrecidos, con ids sueltos o en objetos', () => {
    expect(
      readLiveAugments({
        augments: [{ id: 5 }, 6, { augmentId: 6 }, 'x'],
        offeredAugments: [7, { ID: 8 }],
      }),
    ).toEqual({ chosen: [5, 6], offered: [7, 8] });
  });
});
