import OpenAI, { APIError, toFile } from 'openai';
import type { ZodType } from 'zod';

export class LlmError extends Error {}
/** La key no sirve (401/403): no se reintenta. */
export class LlmAuthError extends LlmError {}
export class LlmRateLimitError extends LlmError {}
/** Se llegó al tope de IA del acceso compartido (diario o global): no se reintenta hasta `retryAfterSec`. */
export class LlmQuotaError extends LlmError {
  constructor(
    message: string,
    readonly retryAfterSec: number,
  ) {
    super(message);
  }
}
/** El modelo respondió, pero no con algo válido (JSON roto, ids fuera de la lista…) tras el reintento. */
export class LlmValidationError extends LlmError {
  constructor(
    message: string,
    readonly problems: string[],
  ) {
    super(message);
  }
}

export interface LlmUsage {
  calls: number;
  promptTokens: number;
  completionTokens: number;
  failures: number;
  rateLimited: number;
  /** Respuestas inválidas que obligaron al reintento / a caer a la heurística. */
  retries: number;
}

export interface LlmClientOptions {
  apiKey: string;
  baseUrl: string;
  model: string;
  log?: { debug(o: object, m?: string): void; warn(o: object, m?: string): void };
  timeoutMs?: number;
  /** Modelo de voz a texto (por defecto `whisper-large-v3-turbo`). */
  sttModel?: string;
  /** Reintentos ante 429 (respetando Retry-After) y ante 5xx/red. */
  max429?: number;
  maxServerErrors?: number;
  /** Tope de espera por un Retry-After (si Groq pide más, se cae a la heurística en vez de colgar la UI). */
  maxRetryAfterMs?: number;
  sleep?: (ms: number) => Promise<void>;
  /** Para tests. */
  openai?: OpenAI;
}

export interface ChatJsonArgs<T> {
  system: string;
  user: string;
  /** Nombre del schema (para `response_format`). */
  name: string;
  /** JSON Schema de la respuesta (se manda al proveedor). */
  jsonSchema: Record<string, unknown>;
  /** Validación estricta con zod. */
  schema: ZodType<T>;
  /** Validación extra (p. ej. ids contra la lista permitida): devuelve los problemas, vacío si está bien. */
  validate?: (data: T) => string[];
}

const header = (e: APIError, name: string): string | undefined => {
  const h = e.headers as unknown as
    { get?: (k: string) => string | null } | Record<string, string> | undefined;
  if (!h) return undefined;
  if (typeof (h as { get?: unknown }).get === 'function')
    return (h as { get(k: string): string | null }).get(name) ?? undefined;
  return (h as Record<string, string>)[name];
};

const shapeHint = (jsonSchema: Record<string, unknown>) =>
  `\n\nRespondé SOLO con un objeto JSON (sin texto antes ni después) con exactamente esta forma:\n${JSON.stringify(jsonSchema)}`;

const STRUCTURED_UNSUPPORTED = /response_format|json_schema|structured|schema/i;

/** Quita ```json … ``` y texto alrededor: algunos modelos igual lo agregan en JSON mode. */
export function extractJson(text: string): unknown {
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(text)?.[1];
  const body = (fenced ?? text).trim();
  const start = body.indexOf('{');
  const end = body.lastIndexOf('}');
  return JSON.parse(start >= 0 && end > start ? body.slice(start, end + 1) : body);
}

/**
 * Cliente de un endpoint OpenAI-compatible (Groq por defecto). Pide salida estructurada (`response_format: json_schema`); si el
 * proveedor/modelo no la soporta, baja a JSON mode (y valida con zod). Una respuesta inválida se reintenta UNA vez diciéndole al modelo qué falló.
 * 429 respeta `Retry-After`. La key solo vive en el server.
 */
export class LlmClient {
  private readonly openai: OpenAI;
  /** Modo actual: arranca estructurado y baja a JSON mode si el proveedor lo rechaza (se recuerda). */
  mode: 'json_schema' | 'json_object' = 'json_schema';
  readonly usage: LlmUsage = {
    calls: 0,
    promptTokens: 0,
    completionTokens: 0,
    failures: 0,
    rateLimited: 0,
    retries: 0,
  };

  constructor(private readonly o: LlmClientOptions) {
    this.openai =
      o.openai ??
      new OpenAI({
        apiKey: o.apiKey,
        baseURL: o.baseUrl,
        maxRetries: 0,
        timeout: o.timeoutMs ?? 25_000,
      });
  }

  private sleep(ms: number): Promise<void> {
    return this.o.sleep ? this.o.sleep(ms) : new Promise((r) => setTimeout(r, ms));
  }

  /**
   * Voz a texto con Whisper (`whisper-large-v3-turbo` en Groq): el mismo endpoint y la misma key (o el acceso compartido) que el resto de la IA, en español.
   * Solo el audio que el usuario grabó con la tecla para hablar: nada de capturar el sistema ni Discord.
   */
  async transcribe(audio: Buffer, mime: string): Promise<string> {
    const ext = /mp4|m4a|aac/.test(mime)
      ? 'm4a'
      : /ogg/.test(mime)
        ? 'ogg'
        : /wav/.test(mime)
          ? 'wav'
          : 'webm';
    try {
      const file = await toFile(audio, `voz.${ext}`, { type: mime || 'audio/webm' });
      const r = await this.openai.audio.transcriptions.create({
        file,
        model: this.o.sttModel ?? 'whisper-large-v3-turbo',
        language: 'es',
      });
      return (r.text ?? '').trim();
    } catch (err) {
      if (err instanceof APIError && (err.status === 401 || err.status === 403))
        throw new LlmAuthError(`El proveedor rechazó la key (${err.status}).`);
      if (err instanceof APIError && err.status === 429)
        throw new LlmRateLimitError('Se acabó la cuota de voz por ahora.');
      throw new LlmError(`No pude transcribir el audio: ${String(err)}`);
    }
  }

  /** Una llamada al modelo con sus reintentos de red/429 y la degradación de modo. Devuelve el texto. */
  private async complete(
    messages: OpenAI.Chat.ChatCompletionMessageParam[],
    args: ChatJsonArgs<unknown>,
  ): Promise<string> {
    let rate = 0;
    let server = 0;
    for (;;) {
      const response_format =
        this.mode === 'json_schema'
          ? ({
              type: 'json_schema',
              json_schema: { name: args.name, strict: true, schema: args.jsonSchema },
            } as const)
          : ({ type: 'json_object' } as const);
      // En JSON mode el proveedor no conoce el schema: la forma va en el prompt (se arma según el modo vigente en CADA envío).
      const sent =
        this.mode === 'json_object'
          ? messages.map((m, i) =>
              i === 0 ? { ...m, content: `${args.system}${shapeHint(args.jsonSchema)}` } : m,
            )
          : messages;
      try {
        const res = await this.openai.chat.completions.create({
          model: this.o.model,
          messages: sent,
          temperature: 0.2,
          response_format,
        });
        this.usage.calls++;
        this.usage.promptTokens += res.usage?.prompt_tokens ?? 0;
        this.usage.completionTokens += res.usage?.completion_tokens ?? 0;
        const text = res.choices[0]?.message?.content;
        if (!text) throw new LlmError('El modelo respondió vacío');
        return text;
      } catch (err) {
        if (!(err instanceof APIError)) {
          if (err instanceof LlmError) throw err;
          if (++server > (this.o.maxServerErrors ?? 2))
            throw new LlmError(`No pude hablar con el LLM: ${String(err)}`);
          await this.sleep(500 * 2 ** (server - 1)); // error de red / timeout
          continue;
        }
        const status = err.status;
        if (status === 401 || status === 403)
          throw new LlmAuthError(`El LLM rechazó la key (${status}). Revisá LLM_API_KEY.`);
        const code = (err as { code?: string | null }).code ?? '';
        if (status === 429 && code.startsWith('quota_')) {
          throw new LlmQuotaError(
            err.message.replace(/^429\s*/, '') ||
              'Llegaste al límite de IA de hoy, seguís con recomendaciones del motor.',
            Number(header(err, 'retry-after')) || 3600,
          );
        }
        if (status === 429) {
          this.usage.rateLimited++;
          const retryAfter = Number(header(err, 'retry-after'));
          const waitMs = (Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter : 2) * 1000;
          if (++rate > (this.o.max429 ?? 2) || waitMs > (this.o.maxRetryAfterMs ?? 20_000))
            throw new LlmRateLimitError(
              `El LLM sigue limitando los pedidos (429, Retry-After ${Math.round(waitMs / 1000)} s)`,
            );
          this.o.log?.warn({ retryAfterMs: waitMs }, 'LLM: 429, espero Retry-After');
          await this.sleep(waitMs);
          continue;
        }
        if (
          (status === 400 || status === 422) &&
          this.mode === 'json_schema' &&
          STRUCTURED_UNSUPPORTED.test(err.message)
        ) {
          this.o.log?.warn(
            { model: this.o.model },
            'LLM: el proveedor no soporta json_schema; paso a JSON mode (con validación zod)',
          );
          this.mode = 'json_object';
          continue;
        }
        if (status !== undefined && status >= 500) {
          if (++server > (this.o.maxServerErrors ?? 2))
            throw new LlmError(`El LLM falló (${status})`);
          await this.sleep(500 * 2 ** (server - 1));
          continue;
        }
        throw new LlmError(`El LLM respondió ${status ?? '?'}: ${err.message}`);
      }
    }
  }

  /** Pide una respuesta JSON validada. Lanza `LlmError` (o subclases) si no se pudo: el llamador cae a la heurística. */
  async chatJson<T>(
    args: ChatJsonArgs<T>,
  ): Promise<{ data: T; usage: { promptTokens: number; completionTokens: number } }> {
    const before = { p: this.usage.promptTokens, c: this.usage.completionTokens };
    const messages: OpenAI.Chat.ChatCompletionMessageParam[] = [
      { role: 'system', content: args.system },
      { role: 'user', content: args.user },
    ];
    let problems: string[] = [];
    for (let attempt = 0; attempt < 2; attempt++) {
      let text: string;
      try {
        text = await this.complete(messages, args as ChatJsonArgs<unknown>);
      } catch (err) {
        this.usage.failures++;
        throw err;
      }
      try {
        const parsed = args.schema.safeParse(extractJson(text));
        if (parsed.success) {
          const extra = args.validate?.(parsed.data) ?? [];
          if (extra.length === 0)
            return {
              data: parsed.data,
              usage: {
                promptTokens: this.usage.promptTokens - before.p,
                completionTokens: this.usage.completionTokens - before.c,
              },
            };
          problems = extra;
        } else {
          problems = parsed.error.issues.map(
            (i) => `${i.path.join('.') || '(raíz)'}: ${i.message}`,
          );
        }
      } catch (err) {
        problems = [`JSON inválido: ${String(err)}`];
      }
      this.usage.retries++;
      // Un reintento diciéndole qué falló.
      messages.push(
        { role: 'assistant', content: text },
        {
          role: 'user',
          content: `Tu respuesta no es válida:\n- ${problems.join('\n- ')}\nCorregila y devolvé solo el JSON.`,
        },
      );
    }
    this.usage.failures++;
    throw new LlmValidationError(
      `El LLM no devolvió una respuesta válida: ${problems.join('; ')}`,
      problems,
    );
  }
}
