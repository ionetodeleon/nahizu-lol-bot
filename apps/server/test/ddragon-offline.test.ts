import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { ARCHETYPES } from '@lolcoach/shared';
import { DdragonClient } from '../src/ddragon/client';
import { offlineFetch } from '../src/ddragon/offline';
import { DdragonService } from '../src/ddragon/service';

const FIXTURES = path.resolve(__dirname, '../../../fixtures/ddragon');
const log = { info() {}, warn() {}, error() {} };

describe('Data Dragon offline (simulador)', () => {
  it('carga el snapshot sin red y trae lo que usan las plantillas de arquetipos', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dd-'));
    const svc = new DdragonService({
      dataDir: dir,
      locales: ['es_MX', 'en_US'],
      log,
      client: new DdragonClient({ fetch: offlineFetch(FIXTURES), retries: 0 }),
    });
    const status = await svc.refresh();
    expect(status.version).toBe('16.23.1');
    const data = svc.get('es_MX')!;
    expect(data.champions.find((c) => c.key === 360)?.name).toBe('Samira');
    expect(data.runes.length).toBe(5);
    expect(data.spells.find((s) => s.key === 4)?.name).toBe('Destello');
    // Todos los ítems que nombran las plantillas existen en el snapshot (si no, el simulador mostraría "ítem desconocido").
    const ids = new Set(data.items.map((i) => i.id));
    const used = new Set<number>(
      [...JSON.stringify(ARCHETYPES).matchAll(/\b(\d{4,5})\b/g)].map((m) => Number(m[1])),
    );
    // 8010 es la runa Conquistador (aparece en una plantilla por error de tipeo histórico): no es un ítem.
    used.delete(8010);
    expect([...used].filter((id) => !ids.has(id))).toEqual([]);
    fs.rmSync(dir, { recursive: true, force: true });
  });
});
