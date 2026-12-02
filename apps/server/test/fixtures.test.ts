import { describe, expect, it } from 'vitest';
import { diffSnapshots, type DiffEvent, type LiveSnapshot } from '@lolcoach/shared';
import { loadConfig } from '../src/config';
import { parseChampSelectSession } from '../src/lcu/champ-select';
import { parseAllGameData } from '../src/liveclient/parse';
import { listScenarios, loadScenario } from '../src/mock/fixture';

const { fixturesDir } = loadConfig({});

function replay(live: Array<{ allgamedata: unknown }>): {
  snapshots: LiveSnapshot[];
  events: DiffEvent[];
} {
  const snapshots: LiveSnapshot[] = [];
  const events: DiffEvent[] = [];
  let prev: LiveSnapshot | null = null;
  for (const f of live) {
    const s = parseAllGameData(f.allgamedata);
    if (!s) throw new Error('frame inválido');
    events.push(...diffSnapshots(prev, s));
    snapshots.push(s);
    prev = s;
  }
  return { snapshots, events };
}

describe('fixtures incluidos', () => {
  it('existen los dos escenarios pedidos (Yone mid vs AP y vs AD/tanque)', async () => {
    const names = await listScenarios(fixturesDir);
    expect(names).toEqual(expect.arrayContaining(['yone-mid-vs-ap', 'yone-mid-vs-ad-tank']));
  });

  it.each(['yone-mid-vs-ap', 'yone-mid-vs-ad-tank'])(
    '%s: cumple el schema y todos los frames se parsean',
    async (name) => {
      const sc = await loadScenario(fixturesDir, name);
      expect(sc.live!.frames.length).toBeGreaterThan(10);
      const times = sc.live!.frames.map((f) => f.atMs);
      expect(times).toEqual([...times].sort((a, b) => a - b));
      for (const f of sc.champSelect!.frames)
        expect(parseChampSelectSession(f.session)).toBeDefined();
      const { snapshots } = replay(sc.live!.frames);
      expect(
        snapshots.every(
          (s) => s.players.length === 10 && s.players.filter((p) => p.isActive).length === 1,
        ),
      ).toBe(true);
    },
  );

  it('champ select: pasa de hover a bloqueo y aparece el rival de línea', async () => {
    const sc = await loadScenario(fixturesDir, 'yone-mid-vs-ap');
    const states = sc.champSelect!.frames.map((f) => parseChampSelectSession(f.session)!);
    expect(states[0]).toMatchObject({
      myChampionId: 0,
      myChampionLocked: false,
      laneOpponentChampionId: null,
    });
    expect(states.some((s) => s.myChampionId === 777 && !s.myChampionLocked)).toBe(true); // hover
    const last = states.at(-1)!;
    expect(last).toMatchObject({
      myChampionId: 777,
      myChampionLocked: true,
      myPosition: 'middle',
      laneOpponentChampionId: 134,
    });
  });

  it('vs AP: los enemigos compran ítems de AP (Rabadon, Liandry, Luden)', async () => {
    const { events } = replay((await loadScenario(fixturesDir, 'yone-mid-vs-ap')).live!.frames);
    const bought = new Set(
      events
        .filter((e) => e.type === 'enemy_item_bought')
        .map((e) => (e as { itemId: number }).itemId),
    );
    for (const id of [3089, 6653, 6655]) expect(bought.has(id)).toBe(true);
    expect(bought.has(3071)).toBe(false);
  });

  it('vs AD/tanque: compran Cuchilla Oscura, Espinas, Eclipse…', async () => {
    const { events } = replay(
      (await loadScenario(fixturesDir, 'yone-mid-vs-ad-tank')).live!.frames,
    );
    const bought = new Set(
      events
        .filter((e) => e.type === 'enemy_item_bought')
        .map((e) => (e as { itemId: number }).itemId),
    );
    for (const id of [3071, 3075, 6692, 3068]) expect(bought.has(id)).toBe(true);
    expect(bought.has(3089)).toBe(false);
  });

  it('mis eventos: compras, muerte y respawn con vuelta a base', async () => {
    const { events } = replay((await loadScenario(fixturesDir, 'yone-mid-vs-ap')).live!.frames);
    const types = new Set(events.map((e) => e.type));
    for (const t of [
      'own_item_bought',
      'level_up',
      'player_died',
      'player_respawned',
      'back_at_base',
    ] as const)
      expect(types.has(t)).toBe(true);
  });

  it('escenario inexistente → error que lista los disponibles', async () => {
    await expect(loadScenario(fixturesDir, 'no-existe')).rejects.toThrow(/yone-mid-vs-ap/);
  });
});
