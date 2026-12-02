import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import pino from 'pino';
import { describe, expect, it } from 'vitest';
import { buildApp } from '../src/app';
import { loadConfig } from '../src/config';
import { SecretsStore } from '../src/settings/secrets';

describe('POST sin cuerpo con Content-Type: application/json (botones de Configuración)', () => {
  const JSON_HDR = { 'content-type': 'application/json' };
  const make = async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'app-empty-'));
    const config = loadConfig({ MOCK: '1', DATA_DIR: dir, LOG_LEVEL: 'silent' });
    const built = await buildApp({
      config,
      log: pino({ level: 'silent' }),
      ddragon: {
        status: () => ({ version: null, locales: [], counts: {}, source: 'none' }),
        get: () => undefined,
      } as never,
      secrets: new SecretsStore(path.join(dir, 'secrets.json'), {}),
      metaSync: {
        sync: async () => ({
          status: 'up-to-date',
          message: 'ok',
          imported: [],
          upToDate: [],
          at: 1,
        }),
        last: null,
      } as never,
      onRestart: () => {},
    });
    return { ...built, dir };
  };

  it('"Buscar ahora" (/api/meta/sync) y "Reiniciar" (/api/restart) responden 200 aunque no lleven cuerpo', async () => {
    const { app, dir } = await make();
    for (const url of ['/api/meta/sync', '/api/restart']) {
      const res = await app.inject({ method: 'POST', url, headers: JSON_HDR }); // sin payload
      expect(res.statusCode, url).toBe(200);
    }
    await app.close();
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('el cierre de sesión y las demás rutas POST sin cuerpo tampoco fallan', async () => {
    const { app, dir } = await make();
    const res = await app.inject({ method: 'POST', url: '/api/access/logout', headers: JSON_HDR });
    expect(res.statusCode).toBe(200);
    // sin el encabezado también (como mandaba antes el cliente del logout)
    expect((await app.inject({ method: 'POST', url: '/api/access/logout' })).statusCode).toBe(200);
    await app.close();
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('un cuerpo vacío en una ruta que SÍ espera datos se valida como vacío (no como error de formato)', async () => {
    const { app, dir } = await make();
    const res = await app.inject({ method: 'PUT', url: '/api/settings', headers: JSON_HDR });
    expect(res.statusCode).toBe(200); // `{}` = no cambia nada
    const bad = await app.inject({
      method: 'PUT',
      url: '/api/settings',
      headers: JSON_HDR,
      payload: '{no es json',
    });
    expect(bad.statusCode).toBe(400); // un JSON roto sigue siendo error
    await app.close();
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('todos los POST sin cuerpo que hace la web quedan cubiertos: el cliente solo manda Content-Type con cuerpo', () => {
    const src = fs.readFileSync(
      path.resolve(__dirname, '../../web/components/dialogs/SettingsDialog.tsx'),
      'utf8',
    );
    expect(src).toMatch(/init\?\.body \? \{ 'Content-Type': 'application\/json' \} : \{\}/);
    expect(src).not.toMatch(
      /headers: \{ 'Content-Type': 'application\/json', \.\.\.\(init\?\.headers/,
    );
  });
});
