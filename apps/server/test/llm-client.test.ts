import { afterEach, describe, expect, it } from 'vitest';
import { z } from 'zod';
import {
  LlmAuthError,
  LlmClient,
  LlmError,
  LlmRateLimitError,
  LlmValidationError,
  extractJson,
} from '../src/llm/client';
import { startFakeLlm, type FakeLlm } from './helpers/fake-llm';

const Schema = z.object({ nextItemId: z.number().int(), reason: z.string().min(1) });
const JSON_SCHEMA = {
  type: 'object',
  required: ['nextItemId', 'reason'],
  properties: { nextItemId: { type: 'integer', enum: [1, 2, 3] }, reason: { type: 'string' } },
};
const ok = (id = 2) => JSON.stringify({ nextItemId: id, reason: 'Porque sí.' });

let fake: FakeLlm | undefined;
afterEach(async () => {
  await fake?.close();
  fake = undefined;
});

async function setup(over: Partial<ConstructorParameters<typeof LlmClient>[0]> = {}) {
  fake = await startFakeLlm();
  const sleeps: number[] = [];
  const client = new LlmClient({
    apiKey: 'gsk_secreta',
    baseUrl: fake.baseUrl,
    model: 'openai/gpt-oss-120b',
    sleep: async (ms) => void sleeps.push(ms),
    timeoutMs: 3000,
    ...over,
  });
  const ask = (validate?: (d: z.infer<typeof Schema>) => string[]) =>
    client.chatJson({
      system: 'sys',
      user: 'usr',
      name: 'eleccion',
      jsonSchema: JSON_SCHEMA,
      schema: Schema,
      ...(validate ? { validate } : {}),
    });
  return { fake, client, sleeps, ask };
}

describe('LlmClient', () => {
  it('pide salida estructurada (json_schema estricto, con los ids permitidos), manda la key como Bearer y suma los tokens', async () => {
    const { fake, client, ask } = await setup();
    fake.replies.push({ content: ok(3), usage: { prompt_tokens: 500, completion_tokens: 40 } });
    const { data, usage } = await ask();
    expect(data).toEqual({ nextItemId: 3, reason: 'Porque sí.' });
    expect(usage).toEqual({ promptTokens: 500, completionTokens: 40 });
    const req = fake.requests[0]!;
    expect(req.auth).toBe('Bearer gsk_secreta');
    expect(req.body.model).toBe('openai/gpt-oss-120b');
    expect(req.body.response_format).toMatchObject({
      type: 'json_schema',
      json_schema: { name: 'eleccion', strict: true },
    });
    expect(req.body.response_format?.json_schema?.schema.properties.nextItemId.enum).toEqual([
      1, 2, 3,
    ]);
    expect(client.usage).toMatchObject({
      calls: 1,
      promptTokens: 500,
      completionTokens: 40,
      failures: 0,
    });
  });

  it('si el proveedor no soporta json_schema baja a JSON mode (con la forma en el prompt) y lo recuerda', async () => {
    const { fake, client, ask } = await setup();
    fake.replies.push(
      {
        status: 400,
        error: "response_format of type 'json_schema' is not supported with this model",
      },
      { content: ok() },
    );
    expect((await ask()).data.nextItemId).toBe(2);
    expect(client.mode).toBe('json_object');
    expect(fake.requests[1]!.body.response_format).toEqual({ type: 'json_object' });
    expect(fake.requests[1]!.body.messages[0]!.content).toContain(
      'Respondé SOLO con un objeto JSON',
    ); // la forma va en el prompt
    await ask(); // la segunda ya va directo en JSON mode
    expect(fake.requests[2]!.body.response_format).toEqual({ type: 'json_object' });
    expect(fake.requests).toHaveLength(3);
  });

  it('tolera JSON dentro de ```json y texto alrededor', async () => {
    const { fake, ask } = await setup();
    fake.replies.push({ content: 'Claro, acá va:\n```json\n' + ok(1) + '\n```\nListo.' });
    expect((await ask()).data.nextItemId).toBe(1);
    expect(extractJson('xx {"a":1} yy')).toEqual({ a: 1 });
    expect(() => extractJson('nada')).toThrow();
  });

  it('una respuesta inválida se reintenta UNA vez diciéndole al modelo qué falló', async () => {
    const { fake, client, ask } = await setup();
    fake.replies.push({ content: JSON.stringify({ nextItemId: 'tres' }) }, { content: ok() });
    expect((await ask()).data.nextItemId).toBe(2);
    expect(fake.requests).toHaveLength(2);
    const retryMsgs = fake.requests[1]!.body.messages;
    expect(retryMsgs.at(-1)!.content).toMatch(/Tu respuesta no es válida/);
    expect(retryMsgs.at(-1)!.content).toMatch(/nextItemId/); // cita el campo que falló
    expect(client.usage.retries).toBe(1);
  });

  it('ids fuera de la lista (validación del llamador) también se reintentan, y si sigue mal → LlmValidationError (cae a la heurística)', async () => {
    const { fake, client, ask } = await setup();
    const validate = (d: { nextItemId: number }) =>
      [1, 2, 3].includes(d.nextItemId) ? [] : [`nextItemId ${d.nextItemId} no está en la lista`];
    fake.replies.push({ content: ok(99) }, { content: ok(3) });
    expect((await ask(validate)).data.nextItemId).toBe(3);

    fake.replies.length = 0;
    fake.replies.push({ content: ok(99) }); // siempre inválida
    await expect(ask(validate)).rejects.toBeInstanceOf(LlmValidationError);
    expect(client.usage.failures).toBe(1);
  });

  it('JSON roto dos veces → LlmValidationError', async () => {
    const { fake, ask } = await setup();
    fake.replies.push({ content: 'esto no es json' });
    await expect(ask()).rejects.toMatchObject({
      name: 'Error',
      problems: [expect.stringMatching(/JSON inválido/)],
    });
  });

  it('429: espera el Retry-After indicado y reintenta', async () => {
    const { fake, sleeps, ask } = await setup();
    fake.replies.push(
      { status: 429, headers: { 'retry-after': '3' }, error: 'rate limit' },
      { content: ok() },
    );
    expect((await ask()).data.nextItemId).toBe(2);
    expect(sleeps).toEqual([3000]);
    expect(fake.requests).toHaveLength(2);
  });

  it('429 con un Retry-After larguísimo: no cuelga la UI, falla rápido con LlmRateLimitError', async () => {
    const { fake, sleeps, client, ask } = await setup();
    fake.replies.push({ status: 429, headers: { 'retry-after': '120' }, error: 'rate limit' });
    await expect(ask()).rejects.toBeInstanceOf(LlmRateLimitError);
    expect(sleeps).toEqual([]);
    expect(client.usage.rateLimited).toBe(1);
  });

  it('429 que no cede: se rinde tras los reintentos configurados', async () => {
    const { fake, sleeps, ask } = await setup({ max429: 2 });
    fake.replies.push({ status: 429, headers: { 'retry-after': '1' }, error: 'rate limit' });
    await expect(ask()).rejects.toBeInstanceOf(LlmRateLimitError);
    expect(sleeps).toEqual([1000, 1000]);
    expect(fake.requests).toHaveLength(3);
  });

  it('401/403: LlmAuthError, sin reintentar', async () => {
    const { fake, ask } = await setup();
    fake.replies.push({ status: 401, error: 'Invalid API Key' });
    await expect(ask()).rejects.toBeInstanceOf(LlmAuthError);
    expect(fake.requests).toHaveLength(1);
  });

  it('5xx se reintenta con backoff; si no se recupera, LlmError', async () => {
    const { fake, sleeps, ask } = await setup();
    fake.replies.push({ status: 503, error: 'overloaded' }, { content: ok() });
    expect((await ask()).data.nextItemId).toBe(2);
    expect(sleeps).toEqual([500]);
    fake.replies.length = 0;
    fake.replies.push({ status: 500, error: 'boom' });
    await expect(ask()).rejects.toBeInstanceOf(LlmError);
  });

  it('respuesta vacía → LlmError', async () => {
    const { fake, ask } = await setup();
    fake.replies.push({ content: '' });
    await expect(ask()).rejects.toThrow(/vacío/);
  });
});
