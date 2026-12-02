import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import pino from 'pino';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildApp } from '../src/app';
import { loadConfig } from '../src/config';
import { SecretsStore, SecretsValidationError, applySecrets } from '../src/settings/secrets';

const dirs: string[] = [];
const tmp = () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'secrets-'));
  dirs.push(d);
  return d;
};
afterEach(() => {
  for (const d of dirs.splice(0)) fs.rmSync(d, { recursive: true, force: true });
  delete process.env.NAHIZU_SUPERVISED;
});

const RIOT = 'RGAPI-aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee';
const LLM = 'gsk_1234567890abcdef';

describe('SecretsStore', () => {
  it('guarda en el archivo local, lo lee al reabrir y no mezcla con otras claves', () => {
    const file = path.join(tmp(), 'secrets.json');
    const s = new SecretsStore(file, {});
    s.update({ riotApiKey: RIOT, llmApiKey: LLM, llmModel: 'openai/gpt-oss-120b' });
    expect(new SecretsStore(file, {}).values()).toMatchObject({ riotApiKey: RIOT, llmApiKey: LLM });
    if (process.platform !== 'win32') expect(fs.statSync(file).mode & 0o777).toBe(0o600); // solo el usuario
  });

  it('el estado nunca incluye el valor de las keys: solo "definida", origen y últimos 4', () => {
    const s = new SecretsStore(path.join(tmp(), 's.json'), {});
    s.update({ riotApiKey: RIOT, llmBaseUrl: 'https://api.groq.com/openai/v1' });
    const st = s.status();
    expect(st.riotApiKey).toEqual({ set: true, source: 'file', last4: 'eeee', value: null });
    expect(JSON.stringify(st)).not.toContain(RIOT);
    expect(st.llmApiKey).toEqual({ set: false, source: null, last4: null, value: null });
    expect(st.llmBaseUrl.value).toBe('https://api.groq.com/openai/v1'); // la URL no es secreta
  });

  it('una variable de entorno gana sobre el archivo y se indica', () => {
    const s = new SecretsStore(path.join(tmp(), 's.json'), {
      RIOT_API_KEY: 'RGAPI-del-entorno-1234',
    });
    s.update({ riotApiKey: RIOT });
    expect(s.status().riotApiKey).toMatchObject({ source: 'env', last4: '1234' });
  });

  it('null o vacío borra; ausente no toca', () => {
    const s = new SecretsStore(path.join(tmp(), 's.json'), {});
    s.update({ riotApiKey: RIOT, llmApiKey: LLM });
    s.update({ riotApiKey: null });
    expect(s.values()).toEqual({ llmApiKey: LLM });
    s.update({ llmApiKey: '  ' });
    expect(s.values()).toEqual({});
  });

  it('valida: claves cortas, URL inválida y campos desconocidos se rechazan', () => {
    const s = new SecretsStore(path.join(tmp(), 's.json'), {});
    expect(() => s.update({ riotApiKey: 'x' })).toThrow(SecretsValidationError);
    expect(() => s.update({ llmBaseUrl: 'no es url' })).toThrow(SecretsValidationError);
    expect(() => s.update({ otra: 'cosa' })).toThrow(SecretsValidationError);
    expect(s.values()).toEqual({});
  });

  it('un archivo roto se ignora (con aviso) y no tira el arranque', () => {
    const file = path.join(tmp(), 's.json');
    fs.writeFileSync(file, '{no es json');
    const warn = vi.fn();
    expect(new SecretsStore(file, {}, warn).values()).toEqual({});
    expect(warn).toHaveBeenCalled();
  });

  it('applySecrets completa la config; el entorno explícito gana', () => {
    const base = loadConfig({ DATA_DIR: tmp() });
    const out = applySecrets(base, { riotApiKey: RIOT, llmApiKey: LLM, llmModel: 'm' }, {});
    expect(out).toMatchObject({ riotApiKey: RIOT, llmApiKey: LLM, llmModel: 'm' });
    const withEnv = applySecrets(
      loadConfig({ DATA_DIR: tmp(), RIOT_API_KEY: 'RGAPI-env-0000' }),
      { riotApiKey: RIOT },
      { RIOT_API_KEY: 'RGAPI-env-0000' },
    );
    expect(withEnv.riotApiKey).toBe('RGAPI-env-0000');
    // sin nada guardado, queda igual
    expect(applySecrets(base, {}, {}).riotApiKey).toBeUndefined();
  });
});

describe('endpoints de keys', () => {
  async function setup(over: { onRestart?: () => void } = {}) {
    const dataDir = tmp();
    const config = loadConfig({ DATA_DIR: dataDir });
    const secrets = new SecretsStore(path.join(dataDir, 'secrets.json'), {});
    const { app } = await buildApp({
      config,
      log: pino({ level: 'silent' }),
      ddragon: { status: () => ({ version: null }), get: () => undefined } as never,
      secrets,
      ...over,
    });
    return { app, secrets };
  }

  it('PUT guarda y GET nunca devuelve los valores', async () => {
    const { app, secrets } = await setup();
    const put = await app.inject({
      method: 'PUT',
      url: '/api/secrets',
      payload: { riotApiKey: RIOT, llmApiKey: LLM },
    });
    expect(put.statusCode).toBe(200);
    expect(put.json().requiresRestart).toBe(true);
    expect(secrets.values().riotApiKey).toBe(RIOT);
    const get = await app.inject({ method: 'GET', url: '/api/secrets' });
    expect(get.body).not.toContain(RIOT);
    expect(get.body).not.toContain(LLM);
    expect(put.body).not.toContain(RIOT);
    expect(get.json().status.riotApiKey).toMatchObject({ set: true, last4: 'eeee' });
    await app.close();
  });

  it('datos inválidos → 400 con el motivo, sin guardar', async () => {
    const { app, secrets } = await setup();
    const res = await app.inject({
      method: 'PUT',
      url: '/api/secrets',
      payload: { riotApiKey: 'x' },
    });
    expect(res.statusCode).toBe(400);
    expect(secrets.values()).toEqual({});
    await app.close();
  });

  it('una página de OTRO origen no puede cambiar las keys (403), ni el webview de la app ni la web propia son bloqueados', async () => {
    const { app, secrets } = await setup();
    const evil = await app.inject({
      method: 'PUT',
      url: '/api/secrets',
      headers: { origin: 'https://evil.example' },
      payload: { riotApiKey: RIOT },
    });
    expect(evil.statusCode).toBe(403);
    expect(secrets.values()).toEqual({});
    for (const origin of ['http://localhost:3000', 'http://tauri.localhost', 'tauri://localhost']) {
      const ok = await app.inject({
        method: 'PUT',
        url: '/api/secrets',
        headers: { origin },
        payload: { llmModel: 'm' },
      });
      expect(ok.statusCode, origin).toBe(200);
    }
    // el mismo hook protege /api/settings
    const evil2 = await app.inject({
      method: 'PUT',
      url: '/api/settings',
      headers: { origin: 'https://evil.example' },
      payload: { flashKey: 'F' },
    });
    expect(evil2.statusCode).toBe(403);
    await app.close();
  });

  it('reinicio: solo bajo supervisión (la app de escritorio lo vuelve a levantar); si no, avisa que no reinicia', async () => {
    const onRestart = vi.fn();
    const { app } = await setup({ onRestart });
    const plain = await app.inject({ method: 'POST', url: '/api/restart' });
    expect(plain.json()).toMatchObject({ restarting: true }); // con onRestart inyectado
    await new Promise((r) => setTimeout(r, 350));
    expect(onRestart).toHaveBeenCalledTimes(1);
    await app.close();

    const { app: app2 } = await setup();
    const none = await app2.inject({ method: 'POST', url: '/api/restart' });
    expect(none.json()).toMatchObject({ ok: true, restarting: false }); // `pnpm dev`: no hay quien lo reinicie
    await app2.close();
  });
});
