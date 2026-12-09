import { describe, expect, it } from 'vitest';
import {
  currentStreak,
  isScoutable,
  rankLabel,
  scoutTags,
  splitRiotId,
  type ScoutFacts,
} from '../src';

const facts = (over: Partial<ScoutFacts> = {}): ScoutFacts => ({
  championName: 'Yone',
  rank: {
    tier: 'GOLD',
    division: 'II',
    leaguePoints: 54,
    wins: 120,
    losses: 110,
    hotStreak: false,
  },
  mastery: { points: 20_000, level: 6, topRank: 3 },
  secondTopPoints: 30_000,
  recent: {
    games: 8,
    wins: 4,
    onChampion: 2,
    results: [true, false, true, false, true, false, true, false],
  },
  masteryKnown: true,
  ...over,
});
const ids = (f: ScoutFacts) => scoutTags(f).map((t) => t.id);

describe('etiquetas de scouting', () => {
  it('un jugador común no tiene etiquetas (no se inventa nada)', () => {
    expect(ids(facts())).toEqual([]);
  });

  it('OTP: casi todas las partidas recientes con el campeón', () => {
    const tags = scoutTags(
      facts({
        recent: {
          games: 10,
          wins: 6,
          onChampion: 7,
          results: Array(10)
            .fill(false)
            .map((_, i) => i % 2 === 0),
        },
      }),
    );
    expect(tags[0]).toMatchObject({ id: 'otp' });
    expect(tags[0]!.detail).toMatch(/7 de sus últimas 10 partidas fueron con Yone/);
  });

  it('OTP por maestría: principal por mucha diferencia (sin historial reciente)', () => {
    expect(
      ids(
        facts({
          recent: null,
          mastery: { points: 400_000, level: 7, topRank: 1 },
          secondTopPoints: 100_000,
        }),
      ),
    ).toContain('otp');
    expect(
      ids(
        facts({
          recent: null,
          mastery: { points: 150_000, level: 7, topRank: 1 },
          secondTopPoints: 100_000,
        }),
      ),
    ).not.toContain('otp');
  });

  it('Primera vez: casi sin maestría y ninguna partida reciente con el campeón', () => {
    const t = scoutTags(
      facts({
        mastery: { points: 900, level: 2, topRank: null },
        recent: { games: 8, wins: 4, onChampion: 0, results: [true, false] },
      }),
    );
    expect(t.map((x) => x.id)).toContain('first_time');
    expect(t.find((x) => x.id === 'first_time')!.detail).toMatch(/900 puntos con Yone/);
    // sin maestría consultada no se afirma nada
    expect(ids(facts({ mastery: null, masteryKnown: false }))).not.toContain('first_time');
  });

  it('rachas: 3+ victorias o la racha de la liga; 4+ derrotas', () => {
    expect(
      ids(
        facts({
          recent: { games: 5, wins: 3, onChampion: 1, results: [true, true, true, false, false] },
        }),
      ),
    ).toContain('win_streak');
    expect(ids(facts({ rank: { ...facts().rank!, hotStreak: true } }))).toContain('win_streak');
    const loss = scoutTags(
      facts({
        recent: { games: 5, wins: 1, onChampion: 1, results: [false, false, false, false, true] },
      }),
    );
    expect(loss.find((x) => x.id === 'loss_streak')!.detail).toBe('4 derrotas seguidas');
    expect(currentStreak([true, true, false])).toBe(2);
    expect(currentStreak([false, false, true])).toBe(-2);
    expect(currentStreak([])).toBe(0);
  });

  it('smurf probable: pocas partidas clasificatorias con winrate muy alto', () => {
    const smurf = facts({
      rank: {
        tier: 'PLATINUM',
        division: 'IV',
        leaguePoints: 10,
        wins: 28,
        losses: 12,
        hotStreak: false,
      },
    });
    expect(scoutTags(smurf).find((t) => t.id === 'smurf')!.detail).toMatch(
      /70% de victorias en solo 40 partidas/,
    );
    expect(ids(facts({ rank: { ...smurf.rank!, wins: 140, losses: 60 } }))).not.toContain('smurf'); // muchas partidas
    expect(ids(facts({ rank: { ...smurf.rank!, wins: 8, losses: 2 } }))).not.toContain('smurf'); // muy pocas para afirmarlo
  });

  it('nombres: solo con Riot ID visible y sin bots; se separa en nombre y tag', () => {
    expect(isScoutable({ name: 'Hide on bush#KR1', isBot: false })).toBe(true);
    expect(isScoutable({ name: 'Yone', isBot: false })).toBe(false); // sin tag: no se puede consultar
    expect(isScoutable({ name: 'Bot#123', isBot: true })).toBe(false);
    expect(splitRiotId('Nombre con # raro#LAS')).toEqual({
      gameName: 'Nombre con # raro',
      tagLine: 'LAS',
    });
    expect(splitRiotId('sinTag')).toBeNull();
  });

  it('Riot ID con espacios, tildes y marcas invisibles', () => {
    expect(splitRiotId('Hide on bush#KR1')).toEqual({ gameName: 'Hide on bush', tagLine: 'KR1' });
    expect(splitRiotId('Ñandú Veloz#ÑAN')).toEqual({ gameName: 'Ñandú Veloz', tagLine: 'ÑAN' });
    // «é» descompuesta (e + acento) y marcas bidi/ancho cero alrededor: se normaliza igual que lo guarda Riot.
    expect(splitRiotId('\u2066Jose\u0301 Luis\u2069\u200B#LAS ')).toEqual({
      gameName: 'José Luis',
      tagLine: 'LAS',
    });
    expect(splitRiotId('   #LAS')).toBeNull();
  });

  it('rango en es_MX (los altos no llevan división)', () => {
    expect(
      rankLabel({
        tier: 'GOLD',
        division: 'II',
        leaguePoints: 54,
        wins: 1,
        losses: 1,
        hotStreak: false,
      }),
    ).toBe('Oro II · 54 PL');
    expect(
      rankLabel({
        tier: 'CHALLENGER',
        division: 'I',
        leaguePoints: 900,
        wins: 1,
        losses: 1,
        hotStreak: false,
      }),
    ).toBe('Retador · 900 PL');
  });
});
