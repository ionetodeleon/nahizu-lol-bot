import {
  ItemChoice,
  allowedChoiceIds,
  choiceErrors,
  type BuildAdvice,
  type Champion,
  type ItemIndex,
  type LiveSnapshot,
} from '@lolcoach/shared';
import { LlmAuthError, type LlmClient, type LlmUsage } from './client';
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
  private latest: Pending | undefined;
  private inFlight: string | undefined;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private lastCallAt = Number.NEGATIVE_INFINITY;
  private disabled = false;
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
  observe(p: Pending): void {
    if (this.disabled) return;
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
    if (this.disabled || !this.latest) return;
    if (this.timer) clearTimeout(this.timer);
    this.cache.delete(this.latest.hash);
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
    try {
      const { data, usage } = await this.o.client.chatJson({
        system: SYSTEM_PROMPT,
        user: buildUserPrompt(p),
        name: 'eleccion_de_items',
        jsonSchema: responseJsonSchema(allowed),
        schema: ItemChoice,
        validate: (c) => choiceErrors(c, allowed),
      });
      this.cache.set(p.hash, data);
      this.game.calls++;
      this.game.promptTokens += usage.promptTokens;
      this.game.completionTokens += usage.completionTokens;
      this.o.log.debug({ nextItemId: data.nextItemId, tokens: usage }, 'LLM: elección recibida');
      this.o.onStatus?.('connected');
      this.o.onResult?.();
    } catch (err) {
      this.game.fallbacks++;
      if (err instanceof LlmAuthError) {
        this.disabled = true; // la key no sirve: no se insiste (hasta reiniciar)
        this.o.onStatus?.('disconnected');
        this.o.log.warn(
          { err: err.message },
          'LLM desactivado: la key fue rechazada. Sigo con la heurística.',
        );
      } else {
        // Falla puntual (429, red, respuesta inválida): se sigue con la heurística y se reintenta recién pasado el intervalo.
        this.o.onStatus?.('connected');
        this.o.log.warn({ err: String(err) }, 'LLM: sin respuesta válida; sigo con la heurística');
      }
    } finally {
      this.inFlight = undefined;
      const cur = this.latest;
      if (cur && cur.hash !== p.hash && !this.cache.has(cur.hash)) this.observe(cur); // el estado cambió mientras esperábamos
    }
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
