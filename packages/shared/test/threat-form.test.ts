import { describe, expect, it } from 'vitest';
import {
  buildAdvice,
  computeThreatProfile,
  explain,
  type LivePlayer,
  type LiveSnapshot,
} from '../src';
import {
  REAL_CHAMPION_MAP,
  REAL_CHAMPS as C,
  REAL_INDEX,
  rplayer,
  rsnapshot,
} from './helpers/catalog-real';

const ctx = { champions: REAL_CHAMPION_MAP, items: REAL_INDEX };

/** Mi equipo con ítems parejos (la "partida normal" contra la que se mide a cada enemigo). */
const allies = (): LivePlayer[] =>
  [C.Darius, C.Karma, C.Janna, C.Ornn].map((c, i) =>
    rplayer(c, {
      name: `A${i}`,
      team: 'ORDER',
      ids: [3089, 3116],
      kills: 2,
      deaths: 2,
      assists: 3,
    }),
  );

/** El MISMO equipo enemigo (Zed, Evelynn, Syndra, Veigar, Lux) en dos estados: atrasado y adelantado. */
function game(form: 'behind' | 'ahead'): LiveSnapshot {
  const k =
    form === 'ahead' ? { kills: 6, deaths: 1, assists: 4 } : { kills: 1, deaths: 6, assists: 1 };
  const items = form === 'ahead' ? [3142, 3157] : [];
  const foes = [
    rplayer(C.Zed, { ids: items, ...k }),
    rplayer(C.Evelynn, { ids: form === 'ahead' ? [6653, 4633] : [], ...k }),
    rplayer(C.Syndra, { ids: form === 'ahead' ? [3089] : [3116], kills: 2, deaths: 2, assists: 3 }),
    rplayer(C.Veigar, { ids: [3089], kills: 2, deaths: 2, assists: 3 }),
    rplayer(C.Lux, { ids: [3116], kills: 2, deaths: 2, assists: 3 }),
  ];
  const s = rsnapshot(
    rplayer(C.Samira, {
      ids: [3031, 3072, 6676, 3006],
      position: 'bottom',
      kills: 3,
      deaths: 2,
      assists: 5,
    }),
    foes,
    { time: 1320, gold: 4000 },
  );
  s.players.push(...allies());
  return s;
}

describe('el peso de cada enemigo escala con su estado real visible', () => {
  it('asesinos ATRASADOS casi no pesan: sin burst, sin etiqueta "Asesino" ni "Amenaza", y quedan marcados como atrasados', () => {
    const t = computeThreatProfile(game('behind'), ctx);
    expect(t.burstThreats).toEqual([]);
    expect(t.tags).not.toContain('burst_assassins');
    expect(t.mainThreat).toBeNull();
    for (const name of ['Zed', 'Evelynn']) {
      const e = t.enemies.find((x) => x.championName === name)!;
      expect(e.strength, name).toBeLessThan(0.9);
      expect(e.labels).not.toContain('assassin');
      expect(e.labels).not.toContain('main_threat');
      expect(e.labels).toContain('behind');
    }
  });

  it('el mismo equipo ADELANTADO sí pesa: burst, "Amenaza" solo para el realmente adelantado y el motivo dice por qué', () => {
    const t = computeThreatProfile(game('ahead'), ctx);
    expect(t.burstThreats).toEqual(expect.arrayContaining(['Zed', 'Evelynn']));
    expect(t.tags).toContain('burst_assassins');
    const zed = t.enemies.find((x) => x.championName === 'Zed')!;
    expect(zed.strength).toBeGreaterThan(1.2);
    expect(zed.summary).toBe('va 6/1/4 con 2 ítems');
    expect(t.enemies.filter((e) => e.labels.includes('main_threat'))).toHaveLength(1); // solo uno
    // los parejos (Veigar, Lux) no son "Amenaza"
    for (const name of ['Veigar', 'Lux'])
      expect(t.enemies.find((x) => x.championName === name)!.labels).not.toContain('main_threat');
    const detail = t.burstDetails.find((d) => d.championName === 'Zed')!;
    expect(detail).toMatchObject({ kills: 6, deaths: 1, completedItems: 2 });
  });

  it('la fuerza sube con el oro de sus ítems, el KDA y los ítems completos (a igualdad de lo demás)', () => {
    const strength = (over: Partial<LivePlayer>) => {
      const s = game('behind');
      const idx = s.players.findIndex((p) => p.championName === 'Zed');
      s.players[idx] = { ...s.players[idx]!, ...over } as LivePlayer;
      return computeThreatProfile(s, ctx).enemies.find((e) => e.championName === 'Zed')!.strength;
    };
    const base = strength({ items: [], kills: 2, deaths: 2, assists: 3 });
    expect(
      strength({ items: [{ id: 3142, slot: 0, count: 1 }], kills: 2, deaths: 2, assists: 3 }),
    ).toBeGreaterThan(base);
    expect(strength({ items: [], kills: 8, deaths: 0, assists: 3 })).toBeGreaterThan(base);
    expect(strength({ items: [], kills: 0, deaths: 8, assists: 0 })).toBeLessThan(base);
  });

  it('al principio de la partida (todos sin ítems) nadie está atrasado: el asesino cuenta', () => {
    const s = rsnapshot(
      rplayer(C.Samira, { position: 'bottom' }),
      [rplayer(C.Zed), rplayer(C.Karma), rplayer(C.Lux), rplayer(C.Veigar), rplayer(C.Syndra)],
      { time: 200 },
    );
    const t = computeThreatProfile(s, ctx);
    expect(t.burstThreats).toEqual(['Zed']);
    expect(t.enemies.find((e) => e.championName === 'Zed')!.strength).toBeCloseTo(1, 1);
  });

  it('el motivo de Ángel Guardián cita el KDA y los ítems cuando el asesino va adelantado (y no aparece si va atrasado)', () => {
    const reason = (form: 'behind' | 'ahead') => {
      const s = game(form);
      const a = buildAdvice({ ...ctx, snapshot: s, topN: 40 });
      const ga = a.candidates.find((c) => c.item.id === 3026);
      const burst = ga?.reasons.find((r) => r.code === 'vs_burst');
      return { burst, text: burst ? explain({ ...ga!, reasons: [burst] }, a.threat) : null };
    };
    const ahead = reason('ahead');
    expect(ahead.burst).toBeDefined();
    expect(ahead.text).toMatch(/Zed \(va 6\/1\/4 con 2 ítems\)/);
    expect(ahead.text).toMatch(/te pueden matar de golpe/);
    expect(reason('behind').burst).toBeUndefined();
  });

  it('Ángel Guardián pierde peso cuando los asesinos están atrasados (mismo equipo, otro estado)', () => {
    const score = (form: 'behind' | 'ahead') =>
      buildAdvice({ ...ctx, snapshot: game(form), topN: 40 }).candidates.find(
        (c) => c.item.id === 3026,
      )?.score ?? 0;
    expect(score('ahead')).toBeGreaterThan(score('behind'));
  });
});
