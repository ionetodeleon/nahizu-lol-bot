import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS } from '@lolcoach/shared';
import { SettingsStore, SettingsValidationError } from '../src/settings/store';

let dir: string;
let file: string;
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'settings-'));
  file = path.join(dir, 'nested', 'settings.json');
});
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

describe('SettingsStore · migración a v4', () => {
  it('quien ya tenía un settings.json conserva el HUD completo y no ve la introducción', () => {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify({ region: 'la2', flashKey: 'F' }));
    expect(new SettingsStore(file).get()).toMatchObject({
      hudPreset: 'full',
      onboarded: true,
      flashKey: 'F',
    });
  });
  it('un usuario nuevo arranca en Simple y con la introducción pendiente', () => {
    expect(new SettingsStore(file).get()).toMatchObject({ hudPreset: 'simple', onboarded: false });
  });
  it('si el archivo ya tiene preset, se respeta', () => {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify({ hudPreset: 'simple', onboarded: false }));
    expect(new SettingsStore(file).get()).toMatchObject({ hudPreset: 'simple', onboarded: false });
  });
});

describe('SettingsStore', () => {
  it('sin archivo usa los defaults (LAS, Flash en D, auto-importar apagado) y toma la región inicial del env', () => {
    expect(new SettingsStore(file).get()).toEqual(DEFAULT_SETTINGS);
    expect(DEFAULT_SETTINGS).toMatchObject({
      region: 'la2',
      flashKey: 'D',
      autoImport: false,
      hotkeys: {},
    });
    expect(new SettingsStore(file, 'na1').get().region).toBe('na1');
  });

  it('persiste los cambios y los recupera al reabrir', () => {
    const a = new SettingsStore(file);
    a.update({ flashKey: 'F', autoImport: true });
    a.update({ region: 'kr', hotkeys: { pushToTalk: 'F9' } });
    const b = new SettingsStore(file);
    expect(b.get()).toMatchObject({
      flashKey: 'F',
      autoImport: true,
      region: 'kr',
      hotkeys: { pushToTalk: 'F9' },
    });
    expect(JSON.parse(fs.readFileSync(file, 'utf8')).flashKey).toBe('F');
    expect(fs.readdirSync(path.dirname(file)).filter((f) => f.endsWith('.tmp'))).toEqual([]); // escritura atómica, sin temporales
  });

  it('un cambio parcial no pisa el resto', () => {
    const s = new SettingsStore(file);
    s.update({ flashKey: 'F' });
    s.update({ autoImport: true });
    expect(s.get()).toMatchObject({ flashKey: 'F', autoImport: true, region: 'la2' });
  });

  it.each([
    [{ flashKey: 'G' }, /flashKey/],
    [{ region: 'mordor' }, /region/],
    [{ autoImport: 'si' }, /autoImport/],
    [{ inventada: 1 }, /inventada|clave/i],
  ])('rechaza %j sin tocar lo guardado', (patch, msg) => {
    const s = new SettingsStore(file);
    s.update({ flashKey: 'F' });
    expect(() => s.update(patch)).toThrow(SettingsValidationError);
    expect(() => s.update(patch)).toThrow(msg);
    expect(s.get().flashKey).toBe('F');
    expect(new SettingsStore(file).get().flashKey).toBe('F');
  });

  it('un archivo roto o inválido vuelve a los defaults y avisa, sin lanzar', () => {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const warnings: string[] = [];
    fs.writeFileSync(file, '{ no es json');
    expect(new SettingsStore(file, undefined, (m) => warnings.push(m)).get()).toEqual(
      DEFAULT_SETTINGS,
    );
    fs.writeFileSync(file, JSON.stringify({ flashKey: 'Z' }));
    expect(new SettingsStore(file, undefined, (m) => warnings.push(m)).get()).toEqual(
      DEFAULT_SETTINGS,
    );
    expect(warnings).toHaveLength(2);
  });

  it('avisa a los oyentes en cada cambio y permite darse de baja', () => {
    const s = new SettingsStore(file);
    const seen: string[] = [];
    const off = s.onChange((x) => seen.push(x.flashKey));
    s.update({ flashKey: 'F' });
    off();
    s.update({ flashKey: 'D' });
    expect(seen).toEqual(['F']);
  });
});

describe('API de settings y estado de Riot', () => {
  it('GET/PUT /api/settings validan, persisten y difunden por WS', async () => {
    const pino = (await import('pino')).default;
    const { buildApp } = await import('../src/app');
    const { loadConfig } = await import('../src/config');
    const { DdragonService } = await import('../src/ddragon/service');
    const config = loadConfig({ DATA_DIR: dir });
    const ddragon = new DdragonService({
      dataDir: dir,
      locales: ['es_MX'],
      log: { info() {}, warn() {}, error() {} },
    });
    const { app, state } = await buildApp({ config, log: pino({ level: 'silent' }), ddragon });
    const events: unknown[] = [];
    const orig = state.hub.broadcast.bind(state.hub);
    state.hub.broadcast = (e, sticky) => (events.push(e), orig(e, sticky));

    expect((await app.inject({ method: 'GET', url: '/api/settings' })).json()).toMatchObject({
      region: 'la2',
      flashKey: 'D',
      autoImport: false,
    });

    const ok = await app.inject({
      method: 'PUT',
      url: '/api/settings',
      payload: { flashKey: 'F', autoImport: true },
    });
    expect(ok.statusCode).toBe(200);
    expect(ok.json()).toMatchObject({ flashKey: 'F', autoImport: true, region: 'la2' }); // lo no enviado no se pisa
    expect(events).toContainEqual({
      type: 'settings',
      settings: expect.objectContaining({ flashKey: 'F' }),
    });
    expect(JSON.parse(fs.readFileSync(path.join(dir, 'settings.json'), 'utf8')).flashKey).toBe('F');

    const bad = await app.inject({
      method: 'PUT',
      url: '/api/settings',
      payload: { flashKey: 'Z' },
    });
    expect(bad.statusCode).toBe(400);
    expect(bad.json().issues[0].path).toBe('flashKey');
    expect((await app.inject({ method: 'GET', url: '/api/settings' })).json().flashKey).toBe('F');

    // CORS: PUT permitido solo desde el origen de la web
    const pre = await app.inject({
      method: 'OPTIONS',
      url: '/api/settings',
      headers: { origin: config.webOrigin, 'access-control-request-method': 'PUT' },
    });
    expect(pre.headers['access-control-allow-methods']).toContain('PUT');
    const evil = await app.inject({
      method: 'OPTIONS',
      url: '/api/settings',
      headers: { origin: 'https://evil.example', 'access-control-request-method': 'PUT' },
    });
    expect(evil.headers['access-control-allow-origin']).toBeUndefined();
    await app.close();
  });
});
