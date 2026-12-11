import { describe, expect, it } from 'vitest';
import { draftAdvice, type DraftInput } from '../src';
import { CHAMPION_MAP, CHAMPS as C } from './helpers/catalog';

const id = (n: string) => C[n]!.key;
const base = (over: Partial<DraftInput> = {}): DraftInput => ({
  role: 'MIDDLE',
  phase: 'pick',
  candidates: [
    { championId: id('Yone'), games: 800, wins: 400 }, // 50 %
    { championId: id('Syndra'), games: 900, wins: 477 }, // 53 %
    { championId: id('Zed'), games: 700, wins: 336 }, // 48 %
    { championId: id('Veigar'), games: 400, wins: 212 }, // 53 %
  ],
  matchup: () => null,
  synergy: () => null,
  pool: new Map(),
  allies: [],
  enemies: [],
  banned: [],
  laneOpponent: null,
  partner: null,
  champion: (n) => CHAMPION_MAP.get(n),
  minSample: 30,
  ...over,
});

describe('coach de draft', () => {
  it('sin pool ni emparejamientos, ordena por fuerza en el parche y lo avisa', () => {
    const a = draftAdvice(base());
    expect(a.picks.map((p) => p.championName)).toEqual(['Syndra', 'Veigar', 'Yone', 'Zed']);
    expect(a.notes.join(' ')).toMatch(/pool/);
    expect(a.picks[0]!.parts[0]!.label).toMatch(/Fuerza en el parche \(53 %, n=900\)/);
  });

  it('el pool sube a quien ya jugás y lo que queda afuera se marca "Fuera de tu pool" (máximo 2)', () => {
    const pool = new Map([[id('Yone'), { games: 20, wins: 14, mastery: 90_000 }]]);
    const a = draftAdvice(base({ pool }));
    expect(a.picks[0]!.championName).toBe('Yone');
    expect(a.picks[0]!.inPool).toBe(true);
    const outside = a.picks.filter((p) => !p.inPool);
    expect(outside).toHaveLength(2);
    expect(outside.every((p) => p.line.startsWith('Fuera de tu pool'))).toBe(true);
  });

  it('el emparejamiento con el rival de línea pesa según la muestra y se explica con n', () => {
    const matchup = (c: number, o: number) =>
      c === id('Zed') && o === id('Syndra') ? { games: 600, wins: 354 } : null; // 59 %
    const a = draftAdvice(base({ matchup, laneOpponent: id('Syndra') }));
    const zed = a.picks.find((p) => p.championName === 'Zed')!;
    expect(zed.line).toBe('Buen counter de Syndra · 59 % n=600');
    expect(a.picks[0]!.championName).toBe('Zed'); // 48 % base (−2) + 9 por el emparejamiento
    // Con una muestra chica (< 10) el dato no cuenta.
    const tiny = draftAdvice(
      base({ matchup: () => ({ games: 5, wins: 5 }), laneOpponent: id('Syndra') }),
    );
    expect(tiny.picks[0]!.championName).toBe('Syndra');
  });

  it('la sinergia con el dúo cuenta la mitad y la composición premia lo que falta', () => {
    const synergy = (c: number, p: number) =>
      c === id('Yone') && p === id('Alistar') ? { games: 400, wins: 232 } : null; // 58 %
    const a = draftAdvice(base({ synergy, partner: id('Alistar') }));
    const yone = a.picks.find((p) => p.championName === 'Yone')!;
    expect(yone.parts.some((p) => p.label.startsWith('Con Alistar'))).toBe(true);
    const comp = draftAdvice(base({ allies: [id('Zed'), id('Yone')] })); // dos AD y ningún AP
    const syndra = comp.picks.find((p) => p.championName === 'Syndra')!;
    expect(syndra.parts.some((p) => p.label === 'Composición del equipo' && p.value > 0)).toBe(
      true,
    );
  });

  it('no sugiere campeones ya elegidos ni baneados', () => {
    const a = draftAdvice(
      base({ enemies: [id('Syndra')], banned: [id('Zed')], allies: [id('Veigar')] }),
    );
    expect(a.picks.map((p) => p.championName)).toEqual(['Yone']);
  });

  it('bans: fuertes en tu rol y los que le cuestan a tu pool', () => {
    const pool = new Map([[id('Yone'), { games: 30, wins: 18, mastery: 0 }]]);
    const matchup = (c: number, o: number) =>
      c === id('Yone') && o === id('Veigar') ? { games: 300, wins: 129 } : null; // 43 %
    const a = draftAdvice(base({ pool, matchup }));
    expect(a.bans).toHaveLength(3);
    const veigar = a.bans.find((b) => b.championName === 'Veigar')!;
    expect(veigar.line).toMatch(/le cuesta a Yone \(43 % n=300\)/);
    expect(a.bans[0]!.championName).toBe('Veigar');
  });

  it('sin datos de la meta no puntúa el pool: lo muestra aparte como «sin datos» y avisa', () => {
    const pool = new Map([[id('Yone'), { games: 10, wins: 6, mastery: 0 }]]);
    const a = draftAdvice(base({ candidates: [], pool }));
    expect(a.picks).toEqual([]);
    expect(a.noData.map((p) => p.championName)).toEqual(['Yone']);
    expect(a.noData[0]!.games).toBe(0);
    expect(a.notes.join(' ')).toMatch(/meta/);
    expect(a.bans).toEqual([]);
  });

  it('un campeón con 0 partidas (Lux) no aparece con puntaje entre los mejores picks', () => {
    const pool = new Map([
      [id('Lux'), { games: 12, wins: 8, mastery: 50_000 }],
      [id('Yone'), { games: 20, wins: 14, mastery: 90_000 }],
    ]);
    const a = draftAdvice(base({ pool }));
    expect(a.picks.some((p) => p.championName === 'Lux')).toBe(false);
    expect(a.picks.every((p) => p.games >= 10)).toBe(true);
    expect(a.noData.map((p) => p.championName)).toEqual(['Lux']);
  });
});
