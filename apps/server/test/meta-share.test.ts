import fs from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { openMemoryDb } from '../src/db';
import { GithubReleaseError, publishAssets } from '../src/meta/github-release';
import type { ParticipantRow } from '../src/meta/extract';
import { MetaService } from '../src/meta/provider';
import {
  META_SCHEMA,
  buildMetaFile,
  importMetaFile,
  mergeManifest,
  packMetaFile,
  sha256,
  unpackMetaFile,
  type MetaManifest,
} from '../src/meta/share';
import { MetaStore } from '../src/meta/store';
import { MetaSync } from '../src/meta/sync';

const row = (o: Partial<ParticipantRow>): ParticipantRow => ({
  championId: 777,
  role: 'MIDDLE',
  win: true,
  runePage: '8000:8001,8011,8021,8031|8100:8111,8121|5008,5008,5011',
  keystone: 8010,
  shards: '5008,5008,5011',
  spells: '4,14',
  boots: 3006,
  itemsFinal: [3031, 3036, 3033, 3156],
  enemyTags: ['ap_heavy'],
  startItems: '1055,2003',
  first3: '3031>3036>3033',
  skillOrder: 'Q>E>W',
  skillStart: 'QEW',
  ...o,
});

function seed(
  patch: string,
  n = 40,
  over: Partial<ParticipantRow> = {},
  champ = 777,
  minSample = 10,
) {
  const store = new MetaStore(openMemoryDb(), { minSample });
  add(store, patch, n, over, champ);
  return store;
}
function add(
  store: MetaStore,
  patch: string,
  n: number,
  over: Partial<ParticipantRow> = {},
  champ = 777,
) {
  for (let i = 0; i < n; i++)
    store.insertMatch(
      {
        matchId: `${patch}-${champ}-${over.role ?? 'M'}-${over.runePage ?? ''}-${i}`,
        platform: 'la2',
        patch,
        queue: 420,
        duration: 1800,
        hasTimeline: true,
      },
      [row({ championId: champ, win: i % 3 !== 0, ...over })],
    );
  store.aggregateAll();
}

describe('exportar la meta (meta:publish)', () => {
  it('solo grupos con muestra suficiente y solo las categorías que la app lee', () => {
    const store = seed('16.23', 40);
    add(store, '16.23', 4, {}, 99); // pocos partidos: no se publica
    const file = buildMetaFile(store, '16.23', 'standard', { minSample: 10 });
    expect(file.groups.map((g) => [g.c, g.r])).toEqual([[777, 'MIDDLE']]);
    const cats = new Set(file.groups[0]!.rows.map((r) => r[0]));
    expect([...cats].sort()).toEqual([
      'boots',
      'core_step',
      'item',
      'rune_page',
      'skill_order',
      'spells',
      'start_items',
      'total',
    ]);
    expect(cats).not.toContain('keystone');
    expect(cats).not.toContain('first3');
  });

  it('limita las páginas de runas (las más jugadas) y no lleva datos personales', () => {
    const store = new MetaStore(openMemoryDb(), { minSample: 5 });
    for (let k = 0; k < 20; k++)
      add(store, '16.23', k + 1, { runePage: `8000:${k},1,2,3|8100:5,6|5008,5008,5011` });
    const file = buildMetaFile(store, '16.23', 'standard', { minSample: 5, maxRunePages: 8 });
    const pages = file.groups[0]!.rows.filter((r) => r[0] === 'rune_page');
    expect(pages).toHaveLength(8);
    expect(Math.min(...pages.map((p) => p[3]))).toBeGreaterThanOrEqual(13); // se quedaron las más jugadas
    const text = JSON.stringify(file);
    expect(text).not.toMatch(/puuid|summonerName|riotId|matchId|RGAPI/i);
  });

  it('comprimido pesa poco y vuelve a leerse igual (con su hash)', () => {
    const store = seed('16.23', 200);
    const pub = packMetaFile(buildMetaFile(store, '16.23', 'standard', { minSample: 10 }));
    expect(pub.entry).toMatchObject({
      patch: '16.23',
      file: 'meta-16.23-standard.json.gz',
      games: 200,
      groups: 1,
    });
    expect(pub.gz.length).toBeLessThan(10_000);
    expect(unpackMetaFile(pub.gz, pub.entry.sha256)).toEqual(pub.file);
  });

  it('rechaza archivos con otro hash, dañados o inválidos', () => {
    const pub = packMetaFile(buildMetaFile(seed('16.23'), '16.23', 'standard', { minSample: 10 }));
    expect(() => unpackMetaFile(pub.gz, '0'.repeat(64))).toThrow(/hash/);
    const garbage = Buffer.from('no es gzip');
    expect(() => unpackMetaFile(garbage, sha256(garbage))).toThrow(/dañado/);
    const bad = zlib.gzipSync(JSON.stringify({ schema: 1, patch: 'x', groups: 'no' }));
    expect(() => unpackMetaFile(bad, sha256(bad))).toThrow(/no es válido/);
    const evil = zlib.gzipSync(
      JSON.stringify({
        ...pub.file,
        groups: [{ c: 1, r: 'MIDDLE', rows: [['hack', 'k', '', 1, 1]] }],
      }),
    );
    expect(() => unpackMetaFile(evil, sha256(evil))).toThrow(/no es válido/); // categorías desconocidas no entran
  });

  it('el manifiesto conserva los 3 parches más nuevos y reemplaza el mismo parche', () => {
    const e = (patch: string, games = 1) => ({
      patch,
      profile: 'standard' as const,
      file: `meta-${patch}-standard.json.gz`,
      sha256: 'a'.repeat(64),
      bytes: 1,
      generatedAt: 'x',
      games,
      groups: 1,
    });
    let m: MetaManifest | null = null;
    for (const p of ['16.20', '16.21', '16.22', '16.23']) m = mergeManifest(m, e(p));
    expect(m!.patches.map((p) => p.patch)).toEqual(['16.23', '16.22', '16.21']);
    m = mergeManifest(m, e('16.23', 99));
    expect(m.patches).toHaveLength(3);
    expect(m.patches[0]!.games).toBe(99);
  });

  it('el manifiesto lleva los dos perfiles por separado (3 parches de cada uno)', () => {
    const e = (patch: string, profile: 'standard' | 'high_elo') => ({
      patch,
      profile,
      file: `meta-${patch}-${profile}.json.gz`,
      sha256: 'b'.repeat(64),
      bytes: 1,
      generatedAt: 'x',
      games: 1,
      groups: 1,
    });
    let m: MetaManifest | null = null;
    for (const p of ['16.21', '16.22', '16.23'])
      for (const pr of ['standard', 'high_elo'] as const) m = mergeManifest(m, e(p, pr));
    m = mergeManifest(m, e('16.24', 'standard'));
    expect(m!.patches.filter((p) => p.profile === 'standard').map((p) => p.patch)).toEqual([
      '16.24',
      '16.23',
      '16.22',
    ]);
    expect(m!.patches.filter((p) => p.profile === 'high_elo')).toHaveLength(3);
  });
});

describe('importar: la instalación de otro jugador funciona SIN recolectar nada', () => {
  it('con los agregados importados el motor lee core, botas, ítems, runas, hechizos e iniciales', () => {
    const author = seed('16.23', 60);
    const file = buildMetaFile(author, '16.23', 'standard', { minSample: 10 });
    const friend = new MetaStore(openMemoryDb(), { minSample: 10 });
    expect(friend.summary().participants).toBe(0);
    importMetaFile(friend.database(), file);

    const a = new MetaService(author, () => '16.23').forChampion(777, 'middle')!;
    const f = new MetaService(friend, () => '16.23').forChampion(777, 'middle')!;
    const q = { championKey: 777, position: 'middle', tags: ['ap_heavy'] as const };
    expect(f.info).toMatchObject({ patch: '16.23', games: 60, fallback: false });
    expect(f.provider.coreBuild?.(q)).toEqual(a.provider.coreBuild?.(q));
    expect(f.provider.coreBuild?.(q)?.ids).toEqual([3031, 3036, 3033]);
    expect(f.provider.bootsDefault?.(q)).toEqual(a.provider.bootsDefault?.(q));
    expect(f.provider.startItems?.(q)).toEqual([1055, 2003]);
    expect(f.provider.itemStat(3156, q)).toEqual(a.provider.itemStat(3156, q));
    expect(f.provider.situationalPool?.(q)).toEqual(a.provider.situationalPool?.(q));
    expect(friend.topRunePages({ patch: '16.23', championId: 777, role: 'MIDDLE' })).toEqual(
      author.topRunePages({ patch: '16.23', championId: 777, role: 'MIDDLE' }),
    );
    expect(
      friend.stats({ patch: '16.23', championId: 777, role: 'MIDDLE' }, 'spells')[0]!.key,
    ).toBe('4,14');
    expect(friend.roleCounts(777)).toEqual({ MIDDLE: 60 });
  });

  it('el orden de subida viaja como skill_order con ctx «seq»: el cliente nuevo lo recupera y el viejo no lo ve', () => {
    const author = seed('16.23', 40, { skillSeq: 'QWEQQRQWQWRWWEEREE' });
    const file = buildMetaFile(author, '16.23', 'standard', { minSample: 10 });
    const rows = file.groups.flatMap((g) => g.rows);
    expect(rows.some((r) => (r[0] as string) === 'skill_seq')).toBe(false);
    expect(rows.filter((r) => r[0] === 'skill_order' && r[2] === 'seq').length).toBeGreaterThan(10);
    const friend = new MetaStore(openMemoryDb(), { minSample: 10 });
    importMetaFile(friend.database(), file);
    const g = { patch: '16.23', championId: 777, role: 'MIDDLE' };
    expect(friend.stats(g, 'skill_seq').find((s) => s.key === 'QWEQQR')?.games).toBe(40);
    // Lo que lee un cliente viejo (ctx vacío) no se contamina.
    expect(friend.stats(g, 'skill_order').map((s) => s.key)).toEqual(['Q>E>W']);
  });

  it('importar de nuevo reemplaza los agregados del parche (no los duplica)', () => {
    const file = buildMetaFile(seed('16.23', 40), '16.23', 'standard', { minSample: 10 });
    const friend = new MetaStore(openMemoryDb(), { minSample: 10 });
    importMetaFile(friend.database(), file);
    importMetaFile(friend.database(), file);
    expect(friend.total({ patch: '16.23', championId: 777, role: 'MIDDLE' }).games).toBe(40);
  });
});

describe('MetaSync: descarga con caché y control de versión', () => {
  const dirs: string[] = [];
  const servers: http.Server[] = [];
  afterEach(async () => {
    for (const s of servers.splice(0))
      await new Promise((r) => (s.closeAllConnections(), s.close(() => r(null))));
    for (const d of dirs.splice(0)) fs.rmSync(d, { recursive: true, force: true });
  });

  interface Hosted {
    files: Map<string, { body: Buffer; type: string }>;
    hits: Map<string, number>;
    url: string;
    close(): Promise<void>;
  }
  async function host(): Promise<Hosted> {
    const files: Hosted['files'] = new Map();
    const hits: Hosted['hits'] = new Map();
    const server = http.createServer((req, res) => {
      const name = (req.url ?? '').replace(/^\//, '');
      hits.set(name, (hits.get(name) ?? 0) + 1);
      const f = files.get(name);
      if (!f) return void res.writeHead(404).end();
      const etag = `"${sha256(f.body).slice(0, 16)}"`;
      if (req.headers['if-none-match'] === etag) return void res.writeHead(304).end();
      res.writeHead(200, { 'Content-Type': f.type, ETag: etag }).end(f.body);
    });
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
    servers.push(server);
    return {
      files,
      hits,
      url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
      close: () => new Promise((r) => (server.closeAllConnections(), server.close(() => r()))),
    };
  }
  function publish(h: Hosted, patch: string, store: MetaStore, manifestOf?: MetaManifest) {
    const pub = packMetaFile(buildMetaFile(store, patch, 'standard', { minSample: 10 }));
    h.files.set(pub.entry.file, { body: pub.gz, type: 'application/gzip' });
    const manifest = mergeManifest(manifestOf ?? null, pub.entry);
    h.files.set('meta-manifest.json', {
      body: Buffer.from(JSON.stringify(manifest)),
      type: 'application/json',
    });
    return { pub, manifest };
  }
  function client(
    h: Hosted | string,
    over: Partial<ConstructorParameters<typeof MetaSync>[0]> = {},
    patch = '16.23',
  ) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sync-'));
    dirs.push(dir);
    const store = new MetaStore(openMemoryDb(), { minSample: 10 });
    const warn = vi.fn();
    const sync = new MetaSync({
      store,
      dataDir: dir,
      currentPatch: () => patch,
      baseUrl: typeof h === 'string' ? h : h.url,
      enabled: true,
      log: { info: () => {}, warn },
      timeoutMs: 2000,
      ...over,
    });
    return { sync, store, dir, warn };
  }

  it('al iniciar baja el manifiesto y el parche vigente, lo verifica e importa', async () => {
    const h = await host();
    publish(h, '16.23', seed('16.23', 60));
    const c = client(h);
    const r = await c.sync.sync();
    expect(r).toMatchObject({ status: 'imported', imported: ['16.23'] });
    expect(c.store.total({ patch: '16.23', championId: 777, role: 'MIDDLE' }).games).toBe(60);
    expect(h.hits.get('meta-16.23-standard.json.gz')).toBe(1);
  });

  it('la segunda vez no vuelve a bajar el archivo (manifiesto con ETag + hash ya importado)', async () => {
    const h = await host();
    publish(h, '16.23', seed('16.23', 60));
    const c = client(h);
    await c.sync.sync();
    const again = await c.sync.sync();
    expect(again).toMatchObject({ status: 'up-to-date', upToDate: ['16.23'], imported: [] });
    expect(h.hits.get('meta-16.23-standard.json.gz')).toBe(1);
    expect(h.hits.get('meta-manifest.json')).toBe(2); // el manifiesto sí se consulta (barato: 304)
  });

  it('si el autor publica una versión nueva (otro hash), la baja y reemplaza; la caché se limpia', async () => {
    const h = await host();
    const { manifest } = publish(h, '16.23', seed('16.23', 60));
    const c = client(h);
    await c.sync.sync();
    publish(h, '16.23', seed('16.23', 100), manifest);
    const r = await c.sync.sync();
    expect(r.status).toBe('imported');
    expect(c.store.total({ patch: '16.23', championId: 777, role: 'MIDDLE' }).games).toBe(100);
    expect(
      fs.readdirSync(path.join(c.dir, 'meta-cache')).filter((f) => f.endsWith('.json.gz')),
    ).toHaveLength(1);
  });

  it('un archivo adulterado (hash distinto) NO se importa y queda lo que ya había', async () => {
    const h = await host();
    const good = publish(h, '16.23', seed('16.23', 60));
    const c = client(h);
    await c.sync.sync();
    // el manifiesto anuncia un hash nuevo pero el archivo servido es otro
    const tampered = seed('16.23', 500);
    const t = packMetaFile(buildMetaFile(tampered, '16.23', 'standard', { minSample: 10 }));
    h.files.set(t.entry.file, { body: t.gz, type: 'application/gzip' });
    h.files.set('meta-manifest.json', {
      body: Buffer.from(
        JSON.stringify(mergeManifest(good.manifest, { ...t.entry, sha256: 'f'.repeat(64) })),
      ),
      type: 'application/json',
    });
    const r = await c.sync.sync();
    expect(r.status).toBe('error');
    expect(c.store.total({ patch: '16.23', championId: 777, role: 'MIDDLE' }).games).toBe(60);
    expect(c.warn).toHaveBeenCalled();
  });

  it('sin internet usa el último manifiesto y sigue con lo importado (nunca lanza)', async () => {
    const h = await host();
    publish(h, '16.23', seed('16.23', 60));
    const c = client(h);
    await c.sync.sync();
    await h.close();
    const r = await c.sync.sync();
    expect(r.status).toBe('offline');
    expect(c.store.total({ patch: '16.23', championId: 777, role: 'MIDDLE' }).games).toBe(60);
    // y desde cero y sin internet tampoco falla
    const lost = client('http://127.0.0.1:1');
    expect((await lost.sync.sync()).status).toBe('offline');
  });

  it('importa el parche vigente y el anterior; ignora los más nuevos que el vigente y los más viejos', async () => {
    const h = await host();
    let manifest: MetaManifest | undefined;
    for (const p of ['16.21', '16.22', '16.23', '16.24'])
      manifest = publish(h, p, seed(p, 30), manifest).manifest;
    const c = client(h, {}, '16.23');
    const r = await c.sync.sync();
    expect(r.imported.sort()).toEqual(['16.22', '16.23']);
    expect(c.store.total({ patch: '16.24', championId: 777, role: 'MIDDLE' }).games).toBe(0);
    expect(c.store.total({ patch: '16.21', championId: 777, role: 'MIDDLE' }).games).toBe(0);
  });

  it('quien recolecta sus propios datos de un parche NO lo pisa con los de otros', async () => {
    const h = await host();
    publish(h, '16.23', seed('16.23', 500));
    const c = client(h);
    add(c.store, '16.23', 40); // datos locales (filas por participante)
    const r = await c.sync.sync();
    expect(r).toMatchObject({ status: 'up-to-date', imported: [] });
    expect(c.store.total({ patch: '16.23', championId: 777, role: 'MIDDLE' }).games).toBe(40);
    expect(h.hits.get('meta-16.23-standard.json.gz') ?? 0).toBe(0);
  });

  it('un schema más nuevo que el de la app se rechaza con el aviso de actualizar', async () => {
    const h = await host();
    const { pub } = publish(h, '16.23', seed('16.23', 60));
    const newer = zlib.gzipSync(JSON.stringify({ ...pub.file, schema: META_SCHEMA + 1 }));
    h.files.set(pub.entry.file, { body: newer, type: 'application/gzip' });
    h.files.set('meta-manifest.json', {
      body: Buffer.from(
        JSON.stringify(
          mergeManifest(null, { ...pub.entry, sha256: sha256(newer), bytes: newer.length }),
        ),
      ),
      type: 'application/json',
    });
    const r = await client(h).sync.sync();
    expect(r.status).toBe('incompatible');
    expect(r.message).toMatch(/actualiz/i);
  });

  it('todavía sin publicar (404), desactivada o sin parche conocido: no hace nada y lo dice', async () => {
    const h = await host();
    expect((await client(h).sync.sync()).message).toMatch(/Todavía no hay meta publicada/);
    expect((await client(h, { enabled: false }).sync.sync()).status).toBe('disabled');
    expect((await client(h, { currentPatch: () => '' }).sync.sync()).status).toBe('idle');
  });

  it('no hay corridas simultáneas', async () => {
    const h = await host();
    publish(h, '16.23', seed('16.23', 60));
    const c = client(h);
    const [a, b] = await Promise.all([c.sync.sync(), c.sync.sync()]);
    expect(a).toBe(b);
    expect(h.hits.get('meta-16.23-standard.json.gz')).toBe(1);
  });
});

describe('publicar como asset del release (GitHub)', () => {
  function fakeGithub(existingRelease: boolean, existingAsset = false) {
    const calls: Array<{ method: string; url: string; auth: string | undefined; body?: unknown }> =
      [];
    const f = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      const u = String(url);
      const method = init?.method ?? 'GET';
      const headers = init?.headers as Record<string, string>;
      calls.push({
        method,
        url: u,
        auth: headers.Authorization,
        ...(typeof init?.body === 'string' ? { body: JSON.parse(init.body) } : {}),
      });
      const json = (status: number, body: unknown) =>
        status === 204
          ? new Response(null, { status })
          : new Response(JSON.stringify(body), { status });
      if (method === 'GET' && u.includes('/releases/tags/meta'))
        return existingRelease
          ? json(200, {
              id: 7,
              assets: existingAsset ? [{ id: 55, name: 'meta-16.23-standard.json.gz' }] : [],
            })
          : json(404, {});
      if (method === 'POST' && u.endsWith('/releases')) return json(201, { id: 7, assets: [] });
      if (method === 'DELETE') return json(204, {});
      if (method === 'POST' && u.includes('/assets')) return json(201, {});
      return json(500, {});
    });
    return { f: f as unknown as typeof fetch, calls };
  }
  const opts = (f: typeof fetch, token = 'github_pat_SECRETO') => ({
    owner: 'o',
    repo: 'r',
    tag: 'meta',
    token,
    fetch: f,
  });
  const files = [
    {
      name: 'meta-16.23-standard.json.gz',
      data: new Uint8Array([1, 2, 3]),
      contentType: 'application/gzip',
    },
    { name: 'meta-manifest.json', data: new Uint8Array([4]), contentType: 'application/json' },
  ];

  it('crea el release la primera vez como PRERELEASE sin "latest" (para no pisar el updater de la app) y sube los archivos', async () => {
    const g = fakeGithub(false);
    const r = await publishAssets(opts(g.f), files);
    const create = g.calls.find((c) => c.method === 'POST' && c.url.endsWith('/releases'))!;
    expect(create.body).toMatchObject({ tag_name: 'meta', prerelease: true, make_latest: 'false' });
    expect(
      g.calls.filter((c) => c.url.includes('uploads.github.com') && c.url.includes('name=')),
    ).toHaveLength(2);
    expect(r.urls).toEqual([
      'https://github.com/o/r/releases/download/meta/meta-16.23-standard.json.gz',
      'https://github.com/o/r/releases/download/meta/meta-manifest.json',
    ]);
    expect(g.calls.every((c) => c.auth === 'Bearer github_pat_SECRETO')).toBe(true);
  });

  it('un asset con el mismo nombre se reemplaza (borra y sube)', async () => {
    const g = fakeGithub(true, true);
    await publishAssets(opts(g.f), files);
    const order = g.calls.map((c) => c.method);
    expect(order.indexOf('DELETE')).toBeLessThan(order.indexOf('POST'));
    expect(g.calls.filter((c) => c.method === 'DELETE')).toHaveLength(1);
  });

  it('sin permiso el error explica qué revisar y NO incluye el token', async () => {
    const f = (async () =>
      new Response('{"message":"Bad credentials"}', { status: 401 })) as unknown as typeof fetch;
    const err = (await publishAssets(opts(f), files).catch(
      (e: unknown) => e,
    )) as GithubReleaseError;
    expect(err).toBeInstanceOf(GithubReleaseError);
    expect(err.status).toBe(401);
    expect(err.message).toMatch(/permiso de escritura/);
    expect(err.message).not.toContain('github_pat_SECRETO');
  });
});
