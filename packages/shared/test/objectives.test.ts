import { describe, expect, it } from 'vitest';
import { clock, objectiveBoard, objectiveWarnings, type GameEvent } from '../src';
import { CHAMPS as C, player, snapshot } from './helpers/catalog';

const base = (time: number, events: GameEvent[] = []) => {
  const s = snapshot(player({ champ: C.Yone!, name: 'Yo' }), [
    player({ champ: C.Syndra!, name: 'Rival' }),
  ]);
  // Un aliado más para poder matar dragones desde mi equipo.
  s.players.push({ ...player({ champ: C.Ornn!, name: 'Aliado' }), team: 'ORDER' });
  return { ...s, gameTime: time, events };
};
const ev = (name: string, time: number, data: Record<string, unknown> = {}, id = 1): GameEvent => ({
  id,
  name,
  time,
  data,
});

describe('timers de objetivos', () => {
  it('sin eventos: usa los primeros spawns de la tabla (dragón 5:00, larvas 8:00, heraldo 15:00, barón 20:00)', () => {
    const b = objectiveBoard(base(60));
    const at = (id: string) => b.rows.find((r) => r.id === id)!;
    expect(at('dragon')).toMatchObject({ state: 'respawning', at: 300, secondsLeft: 240 });
    expect(at('grubs')).toMatchObject({ at: 480 });
    expect(at('herald')).toMatchObject({ at: 900 });
    expect(at('baron')).toMatchObject({ at: 1200 });
    expect(objectiveBoard(base(310)).rows[0]).toMatchObject({ state: 'up' });
  });

  it('después de matar un dragón vuelve a los 5 min, con su tipo; cuenta dragones y alma por equipo', () => {
    const kills = [
      ev('DragonKill', 330, { DragonType: 'Fire', KillerName: 'Aliado' }, 1),
      ev('DragonKill', 660, { DragonType: 'Water', KillerName: 'E-Rival' }, 2),
      ev('DragonKill', 1000, { DragonType: 'Air', KillerName: 'Aliado' }, 3),
      ev('DragonKill', 1300, { DragonType: 'Earth', KillerName: 'Aliado' }, 4),
      ev('DragonKill', 1600, { DragonType: 'Hextech', KillerName: 'Aliado' }, 5),
    ];
    const b = objectiveBoard(base(1700, kills));
    expect(b.dragons).toMatchObject({ ally: 4, enemy: 1, soul: 'ally' });
    expect(b.dragons.types).toEqual(['Infernal', 'Océano', 'Nube', 'Montaña', 'Hextech']);
    // El alma salió con el 4.º dragón de mi equipo (1600): el próximo es el Ancestral a los 6 min.
    expect(b.rows[0]).toMatchObject({ label: 'Dragón Ancestral', at: 1960, secondsLeft: 260 });
    expect(objectiveBoard(base(1100, kills.slice(0, 3))).rows[0]).toMatchObject({
      at: 1300,
      detail: 'Nube',
    });
    // Con el nombre con tag del Riot ID también se reconoce al jugador.
    const tagged = objectiveBoard(
      base(400, [ev('DragonKill', 330, { DragonType: 'Fire', KillerName: 'Aliado#LAS' })]),
    );
    expect(tagged.dragons.ally).toBe(1);
  });

  it('un dragón que mató un súbdito o alguien desconocido no cuenta para nadie, pero igual reinicia el timer', () => {
    const b = objectiveBoard(
      base(400, [ev('DragonKill', 330, { DragonType: 'Fire', KillerName: 'Minion_T100' })]),
    );
    expect(b.dragons).toMatchObject({ ally: 0, enemy: 0, soul: null });
    expect(b.rows[0]!.at).toBe(630);
  });

  it('el heraldo deja de volver pasado su límite y el barón vuelve a los 5 min', () => {
    const b = objectiveBoard(
      base(1190, [ev('HeraldKill', 900, {}, 1), ev('BaronKill', 1210, {}, 2)]),
    );
    expect(b.rows.find((r) => r.id === 'herald')!.state).toBe('gone');
    const baron = objectiveBoard(base(1300, [ev('BaronKill', 1210)])).rows.find(
      (r) => r.id === 'baron',
    )!;
    expect(baron).toMatchObject({ at: 1510, secondsLeft: 210 });
  });

  it('regresión: al inicio lo primero que sale son las Larvas del Vacío (8:00), no el Heraldo', () => {
    const rows = objectiveBoard(base(0)).rows;
    const next = rows.filter((r) => r.state === 'respawning').sort((a, b) => a.at! - b.at!)[0]!;
    expect(next).toMatchObject({ id: 'dragon', at: 300 }); // el dragón (5:00) va primero…
    const grubs = rows.find((r) => r.id === 'grubs')!;
    expect(grubs).toMatchObject({ label: 'Larvas del Vacío', at: 480 });
    // …y a los 7:00 el aviso es de las larvas, nunca del heraldo.
    const w = objectiveWarnings(objectiveBoard(base(420)), 419, 420).map((x) => x.text);
    expect(w).toEqual(['Larvas del Vacío en 60 s']);
    expect(objectiveWarnings(objectiveBoard(base(840)), 839, 840).map((x) => x.text)).toEqual([
      'Heraldo de la Grieta en 60 s',
    ]);
  });

  it('larvas: aparecen a las 8:00, no reaparecen, se van al matar las 3 o cuando llega el heraldo (15:00)', () => {
    const g = (t: number, evs: GameEvent[] = []) =>
      objectiveBoard(base(t, evs)).rows.find((r) => r.id === 'grubs')!;
    expect(g(479)).toMatchObject({ state: 'respawning', secondsLeft: 1 });
    expect(g(480)).toMatchObject({ state: 'up' });
    const kills = [510, 520, 530].map((t, i) => ev('HordeKill', t, {}, i + 1));
    expect(g(515, kills.slice(0, 1)).state).toBe('up'); // matar 1 no las saca
    expect(g(540, kills).state).toBe('gone'); // 3 muertas: sin reaparición (no vuelven a los 4 min)
    expect(g(900).state).toBe('gone'); // las pisa el heraldo
  });

  it('heraldo: aparece a las 15:00, la muerte lo saca y a partir de las 19:45 ya no está', () => {
    const h = (t: number, evs: GameEvent[] = []) =>
      objectiveBoard(base(t, evs)).rows.find((r) => r.id === 'herald')!;
    expect(h(899)).toMatchObject({ state: 'respawning', at: 900 });
    expect(h(900).state).toBe('up');
    expect(h(1000, [ev('HeraldKill', 950)]).state).toBe('gone'); // 950+360 pasa el límite: no vuelve
    expect(h(1190).state).toBe('gone'); // nadie lo mató y el foso pasa al Barón
  });

  it('barón: aparece a las 20:00 y reaparece 5 min después de morir', () => {
    const b = (t: number, evs: GameEvent[] = []) =>
      objectiveBoard(base(t, evs)).rows.find((r) => r.id === 'baron')!;
    expect(b(1199)).toMatchObject({ state: 'respawning', secondsLeft: 1 });
    expect(b(1200).state).toBe('up');
    expect(b(1300, [ev('BaronKill', 1250)])).toMatchObject({ state: 'respawning', at: 1550 });
  });

  it('dragón: con el alma tomada el próximo es el Ancestral, 6 min después del 4.º elemental', () => {
    const kills = [330, 660, 1000, 1300].map((t, i) =>
      ev(
        'DragonKill',
        t,
        { DragonType: ['Fire', 'Water', 'Air', 'Earth'][i], KillerName: 'Aliado' },
        i + 1,
      ),
    );
    const d = objectiveBoard(base(1400, kills)).rows[0]!;
    expect(d).toMatchObject({ label: 'Dragón Ancestral', at: 1660, state: 'respawning' });
    const killed = [
      ...kills,
      ev('DragonKill', 1700, { DragonType: 'Elder', KillerName: 'Aliado' }, 5),
    ];
    expect(objectiveBoard(base(1800, killed)).rows[0]).toMatchObject({ at: 2060 });
  });

  it('no hay Atakhan en el tablero (eliminado en 26.1)', () => {
    expect(objectiveBoard(base(1300)).rows.map((r) => r.id)).toEqual([
      'dragon',
      'grubs',
      'herald',
      'baron',
    ]);
  });

  it('inhibidores: T1 es de ORDER; vuelven a los 5 min o con InhibRespawned, y los viejos no aparecen', () => {
    const events = [
      ev('InhibKilled', 1000, { InhibKilled: 'Barracks_T1_L1', KillerName: 'E-Rival' }, 1),
      ev('InhibKilled', 1100, { InhibKilled: 'Barracks_T2_C1', KillerName: 'Aliado' }, 2),
      ev('InhibKilled', 700, { InhibKilled: 'Barracks_T2_R1', KillerName: 'Aliado' }, 3),
    ];
    const b = objectiveBoard(base(1200, events));
    expect(b.inhibs.map((i) => [i.id, i.side, i.secondsLeft])).toEqual([
      ['Barracks_T1_L1', 'ally', 100],
      ['Barracks_T2_C1', 'enemy', 200],
    ]);
    const back = objectiveBoard(
      base(1200, [...events, ev('InhibRespawned', 1150, { InhibRespawned: 'Barracks_T1_L1' }, 4)]),
    );
    expect(back.inhibs.map((i) => i.id)).toEqual(['Barracks_T2_C1']);
  });

  it('avisos a 60 s y 30 s: una sola vez al cruzar el umbral, sin repetir y sin spam si el tiempo salta', () => {
    const b = (t: number) => objectiveBoard(base(t));
    expect(objectiveWarnings(b(240), 239, 240).map((w) => w.text)).toEqual(['Dragón en 60 s']);
    expect(objectiveWarnings(b(241), 240, 241)).toEqual([]);
    expect(objectiveWarnings(b(270), 269, 270).map((w) => w.text)).toEqual(['Dragón en 30 s']);
    // Un salto largo (pausa, reconexión) avisa los umbrales cruzados, máximo dos.
    expect(objectiveWarnings(b(275), 100, 275).length).toBeLessThanOrEqual(2);
    expect(objectiveWarnings(b(310), 290, 310)).toEqual([]); // ya apareció: nada
  });

  it('el reloj se muestra como m:ss', () => {
    expect(clock(65)).toBe('1:05');
    expect(clock(300)).toBe('5:00');
  });
});
