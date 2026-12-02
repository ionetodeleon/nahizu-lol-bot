import { describe, expect, it } from 'vitest';
import { openMemoryDb } from '../src/db';
import { MetaStore } from '../src/meta/store';
import { PatchService } from '../src/patch/service';

const files: Record<string, unknown> = {
  '16.22.1|champion': { data: { Samira: { key: '360', name: 'Samira', stats: { hp: 570 } } } },
  '16.23.1|champion': {
    data: {
      Samira: { key: '360', name: 'Samira', stats: { hp: 580 } },
      Ahri: { key: '103', name: 'Ahri', stats: { hp: 590 } },
    },
  },
  '16.22.1|item': { data: {} },
  '16.23.1|item': { data: {} },
};

describe('PatchService', () => {
  const make = (mine: number[]) =>
    new PatchService({
      store: {
        read: async (v: string, _l: string, f: string) => files[`${v}|${f}`],
        listVersions: async () => ['16.23.1', '16.22.1'],
      } as never,
      meta: new MetaStore(openMemoryDb(), { minSample: 10 }),
      locale: () => 'es_MX',
      version: () => '16.23.1',
      myChampions: async () => new Set(mine),
      championName: (id) => `C${id}`,
      log: { warn() {} },
    });

  it('compara con el parche anterior y pone primero los cambios de tus campeones', async () => {
    const s = (await make([360]).summary())!;
    expect([s.from, s.to]).toEqual(['16.22', '16.23']);
    expect(s.mineCount).toBe(1);
    expect(s.changes[0]).toMatchObject({
      name: 'Samira',
      mine: true,
      lines: ['Vida base: 570 → 580'],
    });
    expect(s.changes.find((c) => c.name === 'Ahri')).toMatchObject({
      mine: false,
      lines: ['Campeón nuevo'],
    });
    expect(s.impact).toEqual([]); // sin meta de dos parches no hay impacto
  });

  it('sin parche anterior guardado no hay resumen', async () => {
    const svc = new PatchService({
      store: { read: async () => undefined, listVersions: async () => ['16.23.1'] } as never,
      meta: new MetaStore(openMemoryDb(), { minSample: 10 }),
      locale: () => 'es_MX',
      version: () => '16.23.1',
      myChampions: async () => new Set(),
      championName: () => '',
      log: { warn() {} },
    });
    expect(await svc.summary()).toBeNull();
  });
});
