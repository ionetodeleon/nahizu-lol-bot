import { describe, expect, it } from 'vitest';
import type { Champion } from '@lolcoach/shared';
import { parseChampSelectSession, withInferredRoles } from '../src/lcu/champ-select';
import { openMemoryDb } from '../src/db';
import type { ParticipantRow } from '../src/meta/extract';
import { MetaStore } from '../src/meta/store';

const champ = (key: number, tags: string[]): Champion => ({
  id: `C${key}`,
  key,
  name: `C${key}`,
  title: '',
  tags,
  partype: '',
  info: { attack: 5, defense: 5, magic: 5, difficulty: 5 },
  icon: '',
});
const CH = new Map(
  [
    champ(10, ['Fighter']),
    champ(11, ['Fighter', 'Tank']),
    champ(12, ['Mage']),
    champ(13, ['Marksman']),
    champ(14, ['Support']),
    champ(99, ['Marksman']),
  ].map((c) => [c.key, c]),
);
const src = { championOf: (id: number) => CH.get(id) };

const session = (their: number[], myPosition = 'bottom') => ({
  localPlayerCellId: 0,
  myTeam: [{ cellId: 0, championId: 99, assignedPosition: myPosition.toUpperCase() }],
  theirTeam: their.map((id, i) => ({ cellId: 5 + i, championId: id, assignedPosition: '' })),
  actions: [],
  bans: {},
  timer: { phase: 'BAN_PICK' },
});

describe('champ select: roles enemigos y rival de línea', () => {
  it('infiere un rol por enemigo y recalcula al aparecer más picks', () => {
    const parsed = (ids: number[]) => parseChampSelectSession(session(ids))!;
    const some = withInferredRoles(parsed([13, 14]), src);
    expect(some.enemyRoles.map((e) => e.role)).toEqual(['bottom', 'utility']);
    const all = withInferredRoles(parsed([10, 11, 12, 13, 14]), src);
    expect(all.enemyRoles).toHaveLength(5);
    expect(new Set(all.enemyRoles.map((e) => e.role)).size).toBe(5);
  });

  it('en la línea inferior el rival son el ADC y el soporte enemigos', () => {
    const s = withInferredRoles(parseChampSelectSession(session([10, 11, 12, 13, 14]))!, src);
    expect(s.laneOpponents.map((o) => o.championId)).toEqual([13, 14]);
    expect(s.laneOpponentChampionId).toBe(13);
    for (const o of s.laneOpponents) expect(o.confidence).toBeGreaterThan(0);
  });

  it('en otra línea es uno solo, con su confianza', () => {
    const s = withInferredRoles(
      parseChampSelectSession(session([10, 11, 12, 13, 14], 'middle'))!,
      src,
    );
    expect(s.laneOpponents).toHaveLength(1);
    expect(s.laneOpponents[0]!.championId).toBe(12);
  });

  it('usa la distribución de la meta si conoce al campeón (un "tirador" que se juega arriba)', () => {
    const s = withInferredRoles(parseChampSelectSession(session([13], 'top'))!, {
      ...src,
      roleCounts: (id) => (id === 13 ? { TOP: 900, BOTTOM: 100 } : undefined),
    });
    expect(s.enemyRoles[0]!.role).toBe('top');
  });
});

describe('roles con menos del 5 % no se agregan', () => {
  const row = (role: string): ParticipantRow => ({
    championId: 777,
    role,
    win: true,
    runePage: 'p',
    keystone: 1,
    shards: '1',
    spells: '4,14',
    boots: 0,
    itemsFinal: [3031],
    enemyTags: [],
    startItems: null,
    first3: null,
    skillOrder: null,
    skillStart: null,
  });
  it('el off-role queda fuera de meta_agg y del rol más jugado', () => {
    const store = new MetaStore(openMemoryDb(), { minSample: 5 });
    for (let i = 0; i < 40; i++)
      store.insertMatch(
        {
          matchId: `m${i}`,
          platform: 'la2',
          patch: '16.23',
          queue: 420,
          duration: 1800,
          hasTimeline: false,
        },
        [row(i < 39 ? 'MIDDLE' : 'TOP')],
      );
    store.aggregateAll();
    expect(store.total({ patch: '16.23', championId: 777, role: 'MIDDLE' }).games).toBe(39);
    expect(store.total({ patch: '16.23', championId: 777, role: 'TOP' }).games).toBe(0); // 2,5 % < 5 %
    expect(store.roleCounts(777)).toEqual({ MIDDLE: 39 });
  });
});
