import { describe, expect, it } from 'vitest';
import {
  bulletsErrors,
  hardBullets,
  keySpellOf,
  sheetFrom,
  type MatchupFacts,
  type SpellFact,
} from '../src';

const spells: SpellFact[] = [
  {
    key: 'Q',
    name: 'Disparo Pacificador',
    cooldown: [10, 9, 8],
    description: 'Dispara una bala penetrante.',
  },
  {
    key: 'W',
    name: 'Trampa de Yordle',
    cooldown: [25, 20, 16],
    description: 'Inmoviliza al primer campeón que la pisa.',
  },
  { key: 'E', name: 'Red calibre 90', cooldown: [16, 14, 12], description: 'Empuja y ralentiza.' },
  {
    key: 'R',
    name: 'Proyectil Definitivo',
    cooldown: [90, 75, 60],
    description: 'Una bala devastadora.',
  },
];
const facts = (over: Partial<MatchupFacts> = {}): MatchupFacts => ({
  me: 'Samira',
  rival: 'Caitlyn',
  rivalSpells: spells,
  matchup: { winrate: 0.54, games: 812 },
  rivalPeaks: { levels: [2, 6], items: [1] },
  myPeaks: { levels: [6, 11], items: [2] },
  minSample: 30,
  ...over,
});

describe('ficha del matchup', () => {
  it('la habilidad clave es la primera con control (no la R); si no hay, la Q', () => {
    expect(keySpellOf(spells)?.key).toBe('W');
    expect(keySpellOf(spells.map((s) => ({ ...s, description: 'daño' })))?.key).toBe('Q');
    expect(keySpellOf([])).toBeNull();
  });

  it('datos duros: habilidad y enfriamiento al nivel 1, cuándo tradear, picos y winrate con muestra (máx. 4 y 120 caracteres)', () => {
    const b = hardBullets(facts());
    expect(b).toHaveLength(4);
    expect(b[0]).toBe('Esquivá su W (Trampa de Yordle): enfría 25 s al nivel 1.');
    expect(b[1]).toMatch(/Tradeá apenas la gaste/);
    expect(b[2]).toMatch(/niveles 2, 6/);
    expect(b[3]).toBe('Emparejamiento: 54 % de victorias (n=812).');
    expect(b.every((x) => x.length <= 120)).toBe(true);
  });

  it('sin habilidades o sin muestra no inventa: solo lo que hay', () => {
    expect(
      hardBullets(facts({ rivalSpells: [], matchup: null, rivalPeaks: { levels: [], items: [] } })),
    ).toEqual([]);
    const pre = hardBullets(facts({ matchup: { winrate: 0.6, games: 15 } })).at(-1)!;
    expect(pre).toMatch(/preliminar/);
    expect(hardBullets(facts({ matchup: { winrate: 0.9, games: 4 } })).join(' ')).not.toMatch(
      /Emparejamiento/,
    );
  });

  it('control de la IA: rechaza cifras que no están en los datos y acepta las que sí', () => {
    const f = facts();
    expect(
      bulletsErrors(['Esquivá la W: enfría 25 s al nivel 1.', 'Es 54 % con n=812.'], f),
    ).toEqual([]);
    expect(bulletsErrors(['Esquivá la Q: enfría 7 s.'], f)).toEqual([
      'número que no está en los datos: 7',
    ]);
    expect(bulletsErrors(['Gana 71 % de las veces.'], f)).toHaveLength(1);
    expect(bulletsErrors(['Pega fuerte en los niveles 2 y 6.'], f)).toEqual([]);
  });

  it('la ficha lleva el winrate, la habilidad clave y el origen de cada punto', () => {
    const s = sheetFrom(facts(), [{ text: 'x'.repeat(10), source: 'datos' }]);
    expect(s.keySpell).toEqual({ key: 'W', name: 'Trampa de Yordle', cooldown: 25 });
    expect(s.matchup?.games).toBe(812);
  });
});
