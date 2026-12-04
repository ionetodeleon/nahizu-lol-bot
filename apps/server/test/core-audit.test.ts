import { beforeEach, describe, expect, it } from 'vitest';
import { openMemoryDb } from '../src/db';
import { auditCores } from '../src/meta/core-audit';
import type { ParticipantRow } from '../src/meta/extract';
import { MetaStore } from '../src/meta/store';

const row = (o: Partial<ParticipantRow>): ParticipantRow => ({
  championId: 777,
  role: 'MIDDLE',
  win: true,
  runePage: 'p',
  keystone: 8010,
  shards: '1,2,3',
  spells: '4,14',
  boots: 0,
  itemsFinal: [],
  enemyTags: [],
  startItems: null,
  first3: null,
  skillOrder: null,
  skillStart: null,
  ...o,
});
const base = { platform: 'la2', patch: '26.23', queue: 420, duration: 1800, hasTimeline: true };
let store: MetaStore;
let n = 0;
const add = (count: number, wins: number, first3: string, championId = 777) => {
  for (let i = 0; i < count; i++)
    store.insertMatch({ ...base, matchId: `M${n++}` }, [
      row({ championId, first3, win: i < wins }),
    ]);
};
beforeEach(() => {
  store = new MetaStore(openMemoryDb(), { minSample: 30 });
  n = 0;
});
const audit = () => auditCores({ store, patch: '26.23', champions: new Map() });

describe('auditCores', () => {
  it('avisa cuando el core por win rate difiere del más comprado (el caso Zed)', () => {
    add(60, 12, '6693>3158>6694'); // lo más comprado, win rate 20 %
    add(25, 13, '6695>3142>6694'); // intermedio
    add(40, 36, '6692>3142>6694'); // menos comprado, win rate 90 %
    const [r] = audit();
    expect(r!.popularCore).toEqual([6693, 3158, 6694]);
    expect(r!.appCore[0]).toBe(6692);
    expect(r!.issue).toBe('difiere_de_lo_mas_comprado');
  });
  it('sin muestra suficiente avisa que usa la plantilla', () => {
    add(10, 5, '6693>3158>6694', 99);
    const [r] = audit();
    expect(r!.appSource).toBe('plantilla');
    expect(r!.issue).toBe('sin_muestra');
  });
  it('si coinciden, no avisa', () => {
    add(60, 33, '6693>3158>6694');
    const [r] = audit();
    expect(r!.appCore).toEqual([6693, 3158, 6694]);
    expect(r!.issue === null || r!.issue === 'fuera_de_la_plantilla').toBe(true);
  });
});
