import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app';
import { loadConfig } from '../src/config';
import { createLogger } from '../src/logger';

let app: Awaited<ReturnType<typeof buildApp>>['app'] | undefined;
afterEach(async () => {
  await app?.close();
  app = undefined;
});

async function make(extra: Partial<Parameters<typeof buildApp>[0]> = {}) {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'voice-'));
  const built = await buildApp({
    config: loadConfig({ MOCK: '1', DATA_DIR: dataDir, PORT: '0' }),
    log: createLogger({ logLevel: 'silent' }),
    ddragon: {
      status: () => ({ version: '1' }),
      get: () => undefined,
      refresh: async () => ({}),
    } as never,
    ...extra,
  });
  app = built.app;
  await app.ready();
  return app;
}

describe('voz a texto y asistente (API)', () => {
  it('sin IA configurada: /api/voice dice que no y /api/stt responde 503 con un mensaje claro', async () => {
    const a = await make();
    expect((await a.inject({ method: 'GET', url: '/api/voice' })).json()).toEqual({ stt: false });
    const r = await a.inject({
      method: 'POST',
      url: '/api/stt',
      headers: { 'content-type': 'audio/webm' },
      payload: Buffer.alloc(2000),
    });
    expect(r.statusCode).toBe(503);
    expect(r.json().error).toMatch(/IA/);
  });

  it('con IA: manda el audio al proveedor y devuelve el texto; un audio vacío pide mantener la tecla', async () => {
    const seen: Array<{ size: number; mime: string }> = [];
    const a = await make({
      stt: async (audio, mime) => {
        seen.push({ size: audio.length, mime });
        return 'jhin gastó flash';
      },
    });
    expect((await a.inject({ method: 'GET', url: '/api/voice' })).json()).toEqual({ stt: true });
    const ok = await a.inject({
      method: 'POST',
      url: '/api/stt',
      headers: { 'content-type': 'audio/webm;codecs=opus' },
      payload: Buffer.alloc(5000),
    });
    expect(ok.json()).toEqual({ text: 'jhin gastó flash' });
    expect(seen).toEqual([{ size: 5000, mime: 'audio/webm;codecs=opus' }]);
    const empty = await a.inject({
      method: 'POST',
      url: '/api/stt',
      headers: { 'content-type': 'audio/webm' },
      payload: Buffer.alloc(100),
    });
    expect(empty.statusCode).toBe(400);
    expect(empty.json().error).toMatch(/mantené apretada/);
  });

  it('si el proveedor falla, el error es claro y no sale el texto técnico', async () => {
    const a = await make({
      stt: async () => {
        throw new Error('429 raw upstream error {json}');
      },
    });
    const r = await a.inject({
      method: 'POST',
      url: '/api/stt',
      headers: { 'content-type': 'audio/webm' },
      payload: Buffer.alloc(3000),
    });
    expect(r.statusCode).toBe(502);
    expect(r.json().error).toBe(
      'No pude pasar tu voz a texto. Probá de nuevo o escribí la pregunta.',
    );
  });

  it('el asistente valida la pregunta y devuelve respuesta + de dónde salió', async () => {
    const a = await make({
      assistant: async ({ question }) => ({
        intent: 'unknown' as const,
        champion: null,
        spell: null,
        minute: null,
        objective: null,
        ambiguous: null,
        confirm: false,
        answer: `eco: ${question}`,
        source: 'datos' as const,
      }),
    });
    expect(
      (await a.inject({ method: 'POST', url: '/api/assistant', payload: { question: 'x' } }))
        .statusCode,
    ).toBe(400);
    const r = await a.inject({
      method: 'POST',
      url: '/api/assistant',
      payload: { question: 'qué me armo' },
    });
    expect(r.json()).toMatchObject({
      answer: 'eco: qué me armo',
      source: 'datos',
      intent: 'unknown',
    });
  });
});
