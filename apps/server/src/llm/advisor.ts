import {
  ItemChoice,
  allowedChoiceIds,
  type BuildAdvice,
  type Champion,
  type ItemIndex,
  type LiveSnapshot,
} from '@lolcoach/shared';
import { LlmAuthError, LlmQuotaError, type LlmClient, type LlmUsage } from './client';
import { SYSTEM_PROMPT, buildUserPrompt, relevantStateHash, responseJsonSchema } from './prompt';

export interface AdvisorOptions {
  client: LlmClient;
  log: {
    info(o: object | string, m?: string): void;
    warn(o: object | string, m?: string): void;
    debug(o: object | string, m?: string): void;
  };
  /** Espera tras el último cambio de estado antes de llamar (por defecto 3 s). */
  debounceMs?: number;
  /** Mínimo entre dos llamadas automáticas (por defecto 20 s). El botón manual lo ignora. */
  minIntervalMs?: number;
  now?: () => number;
  /** Estado del indicador "IA" de la UI. */
  onStatus?: (s: 'connecting' | 'connected' | 'disconnected') => void;
  /** Llegó una respuesta nueva: que el pipeline recalcule sin esperar al próximo snapshot. */
  onResult?: () => void;
  /** Costo por millón de tokens (opcional): para loguear el costo estimado por partida. */
  pricePerMillion?: { input: number; output: number };
}

/** Qué pasó con la IA para el estado actual (se muestra en la tarjeta: nunca queda un silencio sin explicación). */
export interface AiStatus {
  state: 'used' | 'waiting' | 'not_needed' | 'failed' | 'off';
  message: string;
  latencyMs?: number;
  tokens?: { prompt: number; completion: number };
}

interface Pending {
  hash: string;
  advice: BuildAdvice;
  snapshot: LiveSnapshot;
  items: ItemIndex;
  champions: ReadonlyMap<number, Champion>;
}

/**
 * Decide CUÁNDO llamar al LLM y guarda sus elecciones (ya validadas contra las candidatas).
 * - Debounce de 3 s sobre el estado relevante; caché por hash (mismo estado = misma respuesta, sin llamar).
 * - Como mucho una llamada cada 20 s, salvo "Recalcular".
 * - Cualquier falla deja la heurística: este objeto nunca lanza hacia el pipeline.
 */
export class LlmItemAdvisor {
  private readonly cache = new Map<string, ItemChoice>();
  /** Latencia y tokens de cada elección cacheada, y el último error por estado (para explicar en la UI por qué no apareció la IA). */
  private readonly meta = new Map<
    string,
    { latencyMs: number; prompt: number; completion: number }
  >();
  private readonly failures = new Map<string, string>();
  private lastError: string | null = null;
  private latest: Pending | undefined;
  private inFlight: string | undefined;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private lastCallAt = Number.NEGATIVE_INFINITY;
  private disabled = false;
  /** Tope de IA del acceso compartido: hasta cuándo no se consulta y qué se le muestra al usuario. */
  private quota: { until: number; message: string } | null = null;
  private readonly now: () => number;
  /** Tokens y costo de la partida en curso. */
  private game = { calls: 0, promptTokens: 0, completionTokens: 0, fallbacks: 0 };

  constructor(private readonly o: AdvisorOptions) {
    this.now = o.now ?? Date.now;
  }

  get enabled(): boolean {
    return !this.disabled;
  }

  /** Elección ya validada para este estado (o `undefined`: se usa la heurística). */
  choiceFor(hash: string): ItemChoice | undefined {
    return this.cache.get(hash);
  }

  /** Se llama en cada snapshot: programa (con debounce) una consulta si el estado relevante cambió y no hay respuesta. */
  private get inQuota(): boolean {
    return !!this.quota && this.now() < this.quota.until;
  }

  observe(p: Pending): void {
    if (this.disabled || this.inQuota) return;
    this.latest = p;
    if (this.cache.has(p.hash) || this.inFlight === p.hash) return;
    if (this.timer) clearTimeout(this.timer);
    const wait = Math.max(
      this.o.debounceMs ?? 3000,
      this.lastCallAt + (this.o.minIntervalMs ?? 20_000) - this.now(),
    );
    this.timer = setTimeout(() => void this.run(false).catch(() => {}), wait);
  }

  /** Botón "Recalcular": llama YA con el estado actual (sin debounce, sin esperar los 20 s y sin usar la caché). */
  recalculate(): void {
    if (this.disabled || this.inQuota || !this.latest) return;
    if (this.timer) clearTimeout(this.timer);
    this.cache.delete(this.latest.hash);
    this.meta.delete(this.latest.hash);
    this.failures.delete(this.latest.hash);
    void this.run(true).catch(() => {});
  }

  private async run(manual: boolean): Promise<void> {
    this.timer = undefined;
    const p = this.latest;
    if (!p || this.disabled) return;
    if (!manual && this.cache.has(p.hash)) return;
    if (this.inFlight) return;
    const allowed = allowedChoiceIds(p.advice);
    // Con una sola opción (o ninguna) no hay nada que elegir: el motor ya decidió y no se gasta una llamada.
    if (allowed.length < 2) return;

    this.inFlight = p.hash;
    this.lastCallAt = this.now();
    this.o.onStatus?.('connecting');
    const t0 = this.now();
    const retriesBefore = this.o.client.usage.retries;
    const names = new Map(p.advice.build?.options.map((o) => [o.item.id, o.item.name]) ?? []);
    const stage = p.advice.build?.stage ?? '?';
    try {
      const { data, usage } = await this.o.client.chatJson({
        system: SYSTEM_PROMPT,
        user: buildUserPrompt(p),
        name: 'eleccion_de_items',
        jsonSchema: responseJsonSchema(allowed),
        schema: ItemChoice,
        // Solo el ítem elegido DEBE estar en la lista; los ids de la ruta que sobren se descartan después (no se tira la respuesta por eso).
        validate: (c) =>
          allowed.includes(c.nextItemId)
            ? []
            : [`nextItemId ${c.nextItemId} no está entre las opciones permitidas`],
      });
      const latencyMs = this.now() - t0;
      const clean: ItemChoice = {
        ...data,
        pathIds: [...new Set(data.pathIds)].filter(
          (id) => allowed.includes(id) && id !== data.nextItemId,
        ),
      };
      this.cache.set(p.hash, clean);
      this.meta.set(p.hash, {
        latencyMs,
        prompt: usage.promptTokens,
        completion: usage.completionTokens,
      });
      this.failures.delete(p.hash);
      this.lastError = null;
      this.game.calls++;
      this.game.promptTokens += usage.promptTokens;
      this.game.completionTokens += usage.completionTokens;
      this.o.log.info(
        {
          disparo: manual ? 'manual' : 'automático',
          etapa: stage,
          opciones: allowed.length,
          elegido: names.get(clean.nextItemId) ?? clean.nextItemId,
          motivo: clean.reason,
          confianza: clean.confidence,
          latenciaMs: latencyMs,
          tokens: { entrada: usage.promptTokens, salida: usage.completionTokens },
          reintentos: this.o.client.usage.retries - retriesBefore,
        },
        'LLM: elección recibida',
      );
      this.o.onStatus?.('connected');
      this.o.onResult?.();
    } catch (err) {
      this.game.fallbacks++;
      const latencyMs = this.now() - t0;
      const message = err instanceof Error ? err.message : String(err);
      this.failures.set(p.hash, message);
      this.lastError = message;
      const ctx = {
        disparo: manual ? 'manual' : 'automático',
        etapa: stage,
        opciones: allowed.length,
        latenciaMs: latencyMs,
        error: message,
      };
      if (err instanceof LlmQuotaError) {
        // Tope diario del acceso compartido: aviso discreto, la app sigue con el motor y no se insiste hasta que se renueve.
        this.quota = { until: this.now() + err.retryAfterSec * 1000, message: err.message };
        this.failures.delete(p.hash);
        this.o.onStatus?.('connected');
        this.o.log.warn(ctx, 'LLM: tope de IA alcanzado; sigo con el motor');
      } else if (err instanceof LlmAuthError) {
        this.disabled = true; // la key no sirve: no se insiste (hasta reiniciar)
        this.o.onStatus?.('disconnected');
        this.o.log.warn(ctx, 'LLM desactivado: la key fue rechazada. Sigo con la heurística.');
      } else {
        // Falla puntual (429, red, respuesta inválida): se sigue con la heurística y se reintenta recién pasado el intervalo.
        this.o.onStatus?.('connected');
        this.o.log.warn(ctx, 'LLM: sin respuesta válida; sigo con la heurística');
      }
      this.o.onResult?.(); // la tarjeta muestra por qué no apareció la IA
    } finally {
      this.inFlight = undefined;
      const cur = this.latest;
      if (cur && cur.hash !== p.hash && !this.cache.has(cur.hash)) this.observe(cur); // el estado cambió mientras esperábamos
    }
  }

  /** Qué pasó con la IA para este estado: usada, esperando, innecesaria (una sola opción), fallida (con el motivo) o apagada. */
  statusFor(p: { hash: string; advice: BuildAdvice }): AiStatus {
    if (this.disabled)
      return {
        state: 'off',
        message: this.lastError
          ? `IA apagada: ${this.lastError}`
          : 'IA apagada (la key fue rechazada o se cerró la app).',
      };
    const m = this.meta.get(p.hash);
    if (this.cache.has(p.hash))
      return {
        state: 'used',
        message: 'Elegido por la IA',
        ...(m
          ? { latencyMs: m.latencyMs, tokens: { prompt: m.prompt, completion: m.completion } }
          : {}),
      };
    if (allowedChoiceIds(p.advice).length < 2)
      return {
        state: 'not_needed',
        message: 'IA: una sola opción en este paso, no hace falta consultarla.',
      };
    if (this.inQuota && this.quota) return { state: 'off', message: this.quota.message };
    const failed = this.failures.get(p.hash);
    if (failed) return { state: 'failed', message: `IA sin respuesta (${failed}): uso el motor.` };
    if (this.inFlight === p.hash) return { state: 'waiting', message: 'IA: consultando…' };
    return {
      state: 'waiting',
      message: 'IA: esperando para consultar (agrupo los cambios y respeto el intervalo)…',
    };
  }

  /** Fin de la partida: loguea tokens/costo y limpia. */
  reset(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = undefined;
    const g = this.game;
    if (g.calls > 0 || g.fallbacks > 0) {
      const price = this.o.pricePerMillion;
      const cost = price
        ? (g.promptTokens * price.input + g.completionTokens * price.output) / 1_000_000
        : undefined;
      this.o.log.info(
        {
          llamadas: g.calls,
          tokensEntrada: g.promptTokens,
          tokensSalida: g.completionTokens,
          cayoALaHeuristica: g.fallbacks,
          ...(cost !== undefined ? { costoUSD: Math.round(cost * 10_000) / 10_000 } : {}),
        },
        'LLM: resumen de la partida',
      );
    }
    this.game = { calls: 0, promptTokens: 0, completionTokens: 0, fallbacks: 0 };
    this.cache.clear();
    this.meta.clear();
    this.failures.clear();
    this.latest = undefined;
    this.inFlight = undefined;
  }

  get usage(): LlmUsage {
    return this.o.client.usage;
  }

  /** Hash del estado relevante (lo calcula el pipeline en cada snapshot). */
  static hash(advice: BuildAdvice, snapshot: LiveSnapshot, items: ItemIndex): string {
    return relevantStateHash(advice, snapshot, items);
  }

  stop(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = undefined;
    this.disabled = true;
  }
}
