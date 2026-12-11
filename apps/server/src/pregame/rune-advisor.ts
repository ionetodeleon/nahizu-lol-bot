import { z } from 'zod';
import type { LlmClient } from '../llm/client';
import type { RuneCandidate } from './builder';

const Choice = z.object({ pageIndex: z.number().int(), reason: z.string().min(1) });

export const RUNE_SYSTEM_PROMPT = `Sos el asistente de runas de Nahizu Sensei (League of Legends, LAS). Hablás en español latinoamericano.
Elegí UNA de las páginas de runas completas que te paso ("paginas"), todas con estadísticas reales del parche. No inventes ni mezcles runas: solo devolvés el índice de la página.
- Si el campeón enemigo en tu línea o la composición enemiga justifica claramente una página con menos partidas, podés elegirla; si no, quedate con la primera: ya viene ordenada por popularidad y win rate (la más jugada nunca queda abajo de una con muestra chica).
- "reason": una frase corta en español con el dato clave.`;

export interface RuneAdvisorContext {
  champion: string;
  role: string;
  opponent: string | null;
  enemies: string[];
  names: (id: number) => string;
}

/** Elige entre las páginas de runas COMPLETAS de la meta (nunca arma páginas): si falla o no hay LLM, vale la primera (popularidad y Wilson, como el core). */
export class RuneAdvisor {
  private readonly cache = new Map<string, { index: number; reason: string }>();
  private readonly inFlight = new Set<string>();

  constructor(
    private readonly client: Pick<LlmClient, 'chatJson'>,
    private readonly opts: {
      onResult?: () => void;
      log?: { warn(o: object, m?: string): void };
    } = {},
  ) {}

  choiceFor(key: string) {
    return this.cache.get(key);
  }

  /** Pide la elección en segundo plano (una vez por clave); al llegar avisa por `onResult`. */
  request(key: string, candidates: readonly RuneCandidate[], ctx: RuneAdvisorContext): void {
    if (candidates.length < 2 || this.cache.has(key) || this.inFlight.has(key)) return;
    this.inFlight.add(key);
    const user = JSON.stringify({
      campeon: ctx.champion,
      rol: ctx.role,
      rivalDeLinea: ctx.opponent,
      enemigos: ctx.enemies,
      paginas: candidates.map((c, i) => ({
        indice: i,
        partidas: c.games,
        winrate: Math.round(c.winrate * 1000) / 1000,
        principal: c.page.selectedPerkIds.slice(0, 4).map(ctx.names),
        secundaria: c.page.selectedPerkIds.slice(4).map(ctx.names),
      })),
    });
    const max = candidates.length - 1;
    void this.client
      .chatJson({
        system: RUNE_SYSTEM_PROMPT,
        user,
        name: 'eleccion_de_runas',
        jsonSchema: {
          type: 'object',
          additionalProperties: false,
          required: ['pageIndex', 'reason'],
          properties: {
            pageIndex: { type: 'integer', enum: candidates.map((_, i) => i) },
            reason: { type: 'string' },
          },
        },
        schema: Choice,
        validate: (d) =>
          d.pageIndex < 0 || d.pageIndex > max
            ? [`pageIndex ${d.pageIndex} fuera de 0..${max}`]
            : [],
      })
      .then(({ data }) => {
        this.cache.set(key, { index: data.pageIndex, reason: data.reason });
        this.opts.onResult?.();
      })
      .catch((err) =>
        this.opts.log?.warn(
          { err: String(err) },
          'LLM de runas: sin respuesta, uso la mejor por estadística',
        ),
      )
      .finally(() => this.inFlight.delete(key));
  }
}
