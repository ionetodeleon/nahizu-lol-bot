import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { DdragonClient } from '../src/ddragon/client';
import { DdragonService } from '../src/ddragon/service';
import { DdragonStore, compareVersions } from '../src/ddragon/store';
import { fakeFetch } from './fixtures/ddragon';

const log = { info() {}, warn() {}, error() {} };
let dir: string;

beforeEach(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'ddragon-'));
});
afterEach(async () => {
  await fs.rm(dir, { recursive: true, force: true });
});

const makeService = (f: ReturnType<typeof fakeFetch>) =>
  new DdragonService({
    dataDir: dir,
    locales: ['es_MX', 'en_US'],
    log,
    client: new DdragonClient({ fetch: f.fetch, retries: 0 }),
  });

describe('DdragonService', () => {
  it('descarga la última versión, la cachea en disco y normaliza ambas locales', async () => {
    const f = fakeFetch('15.1.1');
    const status = await makeService(f).refresh();
    expect(status).toMatchObject({
      version: '15.1.1',
      source: 'network',
      locales: ['es_MX', 'en_US'],
    });
    expect(status.counts?.champions).toBe(2);
    expect(await fs.readdir(path.join(dir, 'ddragon', '15.1.1', 'es_MX'))).toHaveLength(4);
    expect(f.calls.filter((c) => c.endsWith('.json') && !c.includes('versions'))).toHaveLength(8);
  });

  it('no vuelve a descargar archivos ya cacheados para esa versión', async () => {
    await makeService(fakeFetch('15.1.1')).refresh();
    const f2 = fakeFetch('15.1.1');
    await makeService(f2).refresh();
    expect(f2.calls).toHaveLength(1); // solo versions.json
  });

  it('sin red usa la versión completa más nueva de la caché', async () => {
    await makeService(fakeFetch('15.1.1')).refresh();
    const status = await makeService(fakeFetch('15.1.1', { fail: true })).refresh();
    expect(status).toMatchObject({ version: '15.1.1', source: 'cache' });
  });

  it('sin red y sin caché queda en source "none" sin lanzar', async () => {
    const status = await makeService(fakeFetch('15.1.1', { fail: true })).refresh();
    expect(status).toMatchObject({ version: null, source: 'none', counts: null });
  });

  it('una versión nueva reemplaza y poda las viejas (deja 2)', async () => {
    for (const v of ['15.1.1', '15.2.1', '15.3.1']) await makeService(fakeFetch(v)).refresh();
    expect(await new DdragonStore(dir).listVersions()).toEqual(['15.3.1', '15.2.1']);
  });
});

describe('compareVersions', () => {
  it('compara numéricamente (15.10 > 15.9)', () => {
    expect(['15.9.1', '15.10.1', '14.24.1'].sort(compareVersions)).toEqual([
      '14.24.1',
      '15.9.1',
      '15.10.1',
    ]);
  });
});
