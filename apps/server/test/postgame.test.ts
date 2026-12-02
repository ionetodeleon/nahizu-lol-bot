import { describe, expect, it } from 'vitest';
import type { LiveSnapshot } from '@lolcoach/shared';
import { openMemoryDb } from '../src/db';
import { GameRecorder } from '../src/postgame/recorder';
import { PostGameService } from '../src/postgame/service';
import { analyzeGame } from '@lolcoach/shared';

const snap = (
  t: number,
  o: { cs?: number; gold?: number; deaths?: number; events?: LiveSnapshot['events'] } = {},
): LiveSnapshot => ({
  gameTime: t,
  gameMode: 'CLASSIC',
  mapNumber: 11,
  activePlayer: {
    name: 'yo',
    level: 5,
    currentGold: o.gold ?? 500,
    runeIds: [],
    stats: {},
    abilityRanks: {},
  },
  players: [
    {
      name: 'yo',
      championId: 777,
      championName: 'Yone',
      team: 'ORDER',
      level: 5,
      position: 'middle',
      kills: 0,
      deaths: o.deaths ?? 0,
      assists: 0,
      creepScore: o.cs ?? 0,
      isDead: false,
      items: [],
      spells: ['a', 'b'],
      isBot: false,
      isActive: true,
    },
  ],
  events: o.events ?? [],
});

describe('GameRecorder', () => {
  it('muestrea cada 30 s, anota muertes con el oro previo y compras; sin partida real devuelve null', () => {
    const r = new GameRecorder();
    for (let t = 0; t <= 600; t += 10) r.push(snap(t, { cs: t / 10, gold: 500 + t }), []);
    r.push(snap(610, { cs: 61, gold: 1400, deaths: 1 }), []);
    r.push(snap(620, { cs: 62, gold: 100, deaths: 1 }), [
      { type: 'own_item_bought', itemId: 3156, at: 620 },
    ]);
    r.addRec(620, 3156, 'porque sí');
    const g = r.finish()!;
    expect(g.samples.length).toBeGreaterThanOrEqual(20);
    expect(g.samples[1]!.t - g.samples[0]!.t).toBeGreaterThanOrEqual(30);
    expect(g.deaths).toEqual([{ t: 610, gold: 1100 }]); // el oro de antes de la muerte (snapshot de 600 s)
    expect(g.purchases[0]).toMatchObject({ itemId: 3156, t: 620 });
    expect(g.recs[0]).toMatchObject({ nextItem: 3156 });
    expect(g.championName).toBe('Yone');
    expect(r.finish()).toBeNull(); // ya se limpió
    const short = new GameRecorder();
    short.push(snap(10), []);
    expect(short.finish()).toBeNull();
  });

  it('detecta el resultado con el evento GameEnd', () => {
    const r = new GameRecorder();
    for (let t = 0; t <= 400; t += 30) r.push(snap(t), []);
    r.push(
      snap(430, { events: [{ id: 1, name: 'GameEnd', time: 430, data: { Result: 'Win' } }] }),
      [],
    );
    expect(r.finish()!.win).toBe(true);
  });
});

describe('PostGameService', () => {
  const analysis = (key: string) =>
    analyzeGame(
      {
        gameKey: key,
        championId: 1,
        championName: 'Yone',
        role: 'middle',
        win: true,
        durationSec: 900,
        multikill: 0,
        controlWard: false,
        samples: [],
        purchases: [],
        deaths: [],
        recs: [],
      },
      { ref: null, itemName: () => 'x', isCompleted: () => true },
    );

  it('guarda, lista, recupera, calcula el progreso y el foco con las últimas partidas', () => {
    const svc = new PostGameService(
      openMemoryDb(),
      () => [],
      (() => {
        let n = 1000;
        return () => n++;
      })(),
    );
    expect(svc.latest()).toBeNull();
    for (const [i, e] of [{ gold_death: 3 }, { gold_death: 2 }, { gold_death: 1 }].entries()) {
      const a = analysis(`g${i}`);
      svc.save({ ...a, errors: e });
    }
    expect(svc.list()).toHaveLength(3);
    expect(svc.latest()!.analysis.gameKey).toBe('g2');
    expect(svc.get(svc.list()[2]!.id)!.gameKey).toBe('g0');
    expect(svc.get(999)).toBeNull();
    expect(svc.progress()[0]!.text).toMatch(/3 → 1/);
    expect(svc.focus()?.type).toBe('gold_death');
    // Guardar la misma partida dos veces no la duplica.
    svc.save({ ...analysis('g2'), errors: {} });
    expect(svc.list()).toHaveLength(3);
  });

  it('la referencia usa la meta recolectada con muestra suficiente y, si no, la aproximada por rol', () => {
    const bench = [
      {
        tier: 'EMERALD',
        role: 'MIDDLE',
        games: 400,
        wins: 200,
        kills: 0,
        deaths: 0,
        assists: 0,
        cs: 400 * 200,
        vision: 0,
        durationSec: 400 * 1800,
      },
    ];
    const real = new PostGameService(openMemoryDb(), () => bench).refFor('middle');
    expect(real.csPerMin).toBeCloseTo(200 / 30, 5);
    expect(real.label).toMatch(/400 partidas/);
    const approx = new PostGameService(openMemoryDb(), () => []).refFor('bottom');
    expect(approx.label).toMatch(/aproximada/);
  });
});

describe('rachas de asesinatos (tarjeta de fin de partida)', () => {
  it('toma la mejor racha propia del evento Multikill (no la de otros)', () => {
    const r = new GameRecorder();
    const ev = (name: string, streak: number) => ({
      id: streak,
      name: 'Multikill',
      time: 100,
      data: { KillerName: name, KillStreak: streak },
    });
    for (let t = 0; t <= 400; t += 30) r.push(snap(t), []);
    r.push(snap(430, { events: [ev('yo#LAS', 3), ev('otro', 5), ev('Yo', 4)] }), []);
    expect(r.finish()!.multikill).toBe(4);
  });
});
