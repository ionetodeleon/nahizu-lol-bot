import { describe, expect, it, vi } from 'vitest';
import type { DdragonLocaleData, ItemChoice, LiveSnapshot, ServerEvent } from '@lolcoach/shared';
import { loadConfig } from '../src/config';
import { openMemoryDb } from '../src/db';
import { LlmItemAdvisor } from '../src/llm/advisor';
import type { LlmClient } from '../src/llm/client';
import { RecommendationLog } from '../src/llm/rec-log';
import { GamePipeline } from '../src/pipeline';
import { StateStore } from '../src/state';
import { CHAMPS, ITEMS, player, snapshot } from '../../../packages/shared/test/helpers/catalog';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const config = loadConfig({ MOCK: '1' });
const ddragon = {
  get: (): DdragonLocaleData => ({
    locale: 'es_MX',
    items: ITEMS,
    runes: [],
    spells: [],
    champions: Object.values(CHAMPS),
  }),
};
const log = { info: vi.fn(), warn: vi.fn(), debug: vi.fn() };

/** Core de la plantilla de Jinx ya armado: lo que sigue son situacionales (opciones entre las que puede elegir el LLM). */
const CORE = [3031, 3006, 3036, 3033];
const jinx = (ids: number[] = []) =>
  player({ champ: CHAMPS.Jinx!, ids: ids.length ? ids : CORE, position: 'bottom' });
const foe = (c: keyof typeof CHAMPS, ids: number[] = []) => player({ champ: CHAMPS[c]!, ids });
const mixed = () => [foe('Darius'), foe('Zed'), foe('Caitlyn'), foe('Lux'), foe('Veigar')];
const apHeavy = () => [
  foe('Karma', [3116]),
  foe('Evelynn', [6653]),
  foe('Syndra', [3089, 3157]),
  foe('Veigar', [3089]),
  foe('Lux', [3135]),
];
const at = (
  t: number,
  me: ReturnType<typeof jinx>,
  en: ReturnType<typeof mixed>,
  gold = 2000,
): LiveSnapshot => snapshot(me, en, { gold, time: t });

function harness(
  opts: {
    llm?: (n: number, args: { allowed: number[] }) => ItemChoice | Error;
    debounceMs?: number;
  } = {},
) {
  const state = new StateStore(config);
  const events: ServerEvent[] = [];
  const orig = state.hub.broadcast.bind(state.hub);
  state.hub.broadcast = (e, sticky) => (events.push(e), orig(e, sticky));
  const db = openMemoryDb();
  const calls: number[][] = [];
  let n = 0;
  const client = {
    usage: {
      calls: 0,
      promptTokens: 0,
      completionTokens: 0,
      failures: 0,
      rateLimited: 0,
      retries: 0,
    },
    chatJson: vi.fn(async (args: Parameters<LlmClient['chatJson']>[0]) => {
      const allowed = (args.jsonSchema as { properties: { nextItemId: { enum: number[] } } })
        .properties.nextItemId.enum;
      calls.push(allowed);
      const out = opts.llm?.(++n, { allowed });
      if (!out) throw new Error('sin LLM');
      if (out instanceof Error) throw out;
      return { data: out, usage: { promptTokens: 800, completionTokens: 30 } };
    }),
  } as unknown as LlmClient;
  const ref: { p?: GamePipeline } = {};
  const advisor = opts.llm
    ? new LlmItemAdvisor({
        client,
        log,
        debounceMs: opts.debounceMs ?? 10,
        minIntervalMs: 0,
        onResult: () => ref.p?.refresh(),
      })
    : undefined;
  const recLog = new RecommendationLog(db);
  const pipeline = new GamePipeline(state, ddragon, 'es_MX', undefined, log, advisor, recLog);
  ref.p = pipeline;
  return { state, pipeline, events, db, calls, advisor, client };
}

describe('la tarjeta explica qué pasó con la IA (nunca un silencio)', () => {
  it('sin IA configurada: dice que está apagada', () => {
    const h = harness();
    h.pipeline.push(at(900, jinx(), apHeavy()));
    expect(h.state.recommendation!.ai).toMatchObject({ state: 'off' });
    expect(h.state.recommendation!.ai!.message).toMatch(/Sin key de IA/);
  });

  it('mientras consulta: "esperando"; al responder: "used" con la latencia y los tokens, y la fuente pasa a "llm"', async () => {
    const h = harness({
      llm: (_n, { allowed }) => ({
        nextItemId: allowed[0]!,
        pathIds: [],
        reason: 'Porque hay mucho daño mágico.',
        confidence: 0.8,
      }),
    });
    h.pipeline.push(at(900, jinx(), apHeavy()));
    expect(h.state.recommendation!.ai).toMatchObject({ state: 'waiting' });
    await sleep(120);
    const rec = h.state.recommendation!;
    expect(rec.source).toBe('llm');
    expect(rec.ai).toMatchObject({
      state: 'used',
      message: 'Elegido por la IA',
      tokens: { prompt: 800, completion: 30 },
    });
    expect(rec.ai!.latencyMs).toBeGreaterThanOrEqual(0);
  });

  it('si la IA falla: "failed" con el motivo, la fuente sigue siendo el motor y queda en el log con su contexto', async () => {
    log.warn.mockClear();
    const h = harness({ llm: () => new Error('429 rate limited') });
    h.pipeline.push(at(900, jinx(), apHeavy()));
    await sleep(120);
    const rec = h.state.recommendation!;
    expect(rec.source).toBe('heuristic');
    expect(rec.ai).toMatchObject({ state: 'failed' });
    expect(rec.ai!.message).toMatch(/429/);
    const [ctx] = log.warn.mock.calls.at(-1) as [Record<string, unknown>];
    expect(ctx).toMatchObject({ disparo: 'automático', etapa: 'situational' });
    expect(String(ctx.error)).toMatch(/429/);
    expect(typeof ctx.latenciaMs).toBe('number');
  });

  it('con una sola opción en el paso: "not_needed" y no se llama', async () => {
    const h = harness({ llm: () => new Error('no debería llamarse') });
    h.pipeline.push(at(900, jinx([3031]), apHeavy())); // paso de botas: una sola opción
    await sleep(80);
    expect(h.calls).toHaveLength(0);
    expect(h.state.recommendation!.ai).toMatchObject({ state: 'not_needed' });
  });
});

describe('LLM + motor en el pipeline', () => {
  it('sin LLM: la recomendación es heurística; con LLM, cuando responde pasa a fuente "llm" con su motivo, eligiendo SOLO entre las candidatas', async () => {
    const h = harness({
      llm: (_n, { allowed }) => ({
        nextItemId: allowed.at(-1)!,
        pathIds: allowed.slice(0, 2),
        reason: 'Lo elijo por el daño mágico del equipo rival.',
        confidence: 0.85,
      }),
    });
    h.pipeline.push(at(900, jinx(), apHeavy()));
    const first = h.state.recommendation!;
    expect(first.source).toBe('heuristic'); // mientras el LLM piensa, vale la heurística
    await sleep(120);
    const rec = h.state.recommendation!;
    expect(rec.source).toBe('llm');
    expect(rec.reason).toBe('Lo elijo por el daño mágico del equipo rival.');
    expect(h.calls[0]).toContain(rec.nextItemId); // el id elegido estaba en la lista que se le dio
    expect(rec.confidence).toBe(0.85);
    expect(h.calls).toHaveLength(1);
    // los ticks siguientes con el mismo estado relevante no llaman de nuevo
    for (let t = 901; t < 906; t++) h.pipeline.push(at(t, jinx(), apHeavy(), 2000 + t));
    await sleep(60);
    expect(h.calls).toHaveLength(1);
    expect(h.state.recommendation!.source).toBe('llm');
  });

  it('un id inventado por el modelo se descarta: sigue la heurística y nunca se muestra', async () => {
    const h = harness({
      llm: () => ({
        nextItemId: 999_999,
        pathIds: [],
        reason: 'Un ítem que no existe.',
        confidence: 0.9,
      }),
    });
    h.pipeline.push(at(900, jinx(), apHeavy()));
    await sleep(120);
    expect(h.state.recommendation!.source).toBe('heuristic');
    expect(ITEMS.some((i) => i.id === h.state.recommendation!.nextItemId)).toBe(true);
  });

  it('si el LLM falla la app sigue con la heurística (modo offline), sin errores hacia la UI', async () => {
    const h = harness({ llm: () => new Error('429 rate limited') });
    h.pipeline.push(at(900, jinx(), apHeavy()));
    await sleep(100);
    expect(h.state.recommendation).not.toBeNull();
    expect(h.state.recommendation!.source).toBe('heuristic');
  });

  it('"Recalcular" fuerza una nueva consulta al estado actual', async () => {
    const h = harness({
      llm: (n, { allowed }) => ({
        nextItemId: allowed[0]!,
        pathIds: [],
        reason: `Respuesta ${n} del modelo.`,
        confidence: 0.7,
      }),
    });
    h.pipeline.push(at(900, jinx(), apHeavy()));
    await sleep(100);
    expect(h.state.recommendation!.reason).toBe('Respuesta 1 del modelo.');
    h.pipeline.recalculate();
    await sleep(60);
    expect(h.calls).toHaveLength(2);
    expect(h.state.recommendation!.reason).toBe('Respuesta 2 del modelo.');
  });

  it('sin LLM configurado recalculate() no hace nada', () => {
    const h = harness();
    h.pipeline.push(at(900, jinx(), apHeavy()));
    expect(() => h.pipeline.recalculate()).not.toThrow();
    expect(h.state.recommendation!.source).toBe('heuristic');
  });
});

describe('historial de cambios y registro por partida', () => {
  it('cuando el próximo ítem cambia por lo que compraron los enemigos, queda en el historial con el motivo ("Syndra compró …")', () => {
    const h = harness();
    h.pipeline.push(at(840, jinx(), mixed()));
    const before = h.state.recommendation!.nextItemId;
    // los magos del rival compran ítems de AP: cambia la amenaza (y el próximo ítem)
    const after = [
      foe('Darius'),
      foe('Zed'),
      foe('Caitlyn'),
      foe('Lux', [3089, 3157]),
      foe('Veigar', [3089, 3135]),
    ];
    h.pipeline.push(at(900, jinx(), after));
    const now = h.state.recommendation!.nextItemId;
    expect(now).not.toBe(before); // (con este escenario el motor cambia de ítem)
    const entry = h.state.history[0]!;
    expect(entry).toMatchObject({ at: 900, fromId: before, toId: now, source: 'heuristic' });
    expect(entry.because).toMatch(/(Lux|Veigar) compró /);
    expect(h.events.some((e) => e.type === 'history' && e.entries.length === 1)).toBe(true);
  });

  it('comprar justo el ítem recomendado NO es un "cambio de recomendación" (es progreso)', () => {
    const h = harness();
    h.pipeline.push(at(900, jinx(), mixed()));
    const next = h.state.recommendation!.nextItemId;
    h.pipeline.push(at(960, jinx([...CORE, next]), mixed()));
    expect(h.state.history).toEqual([]);
  });

  it('el historial se limpia al terminar la partida', () => {
    const h = harness();
    h.pipeline.push(at(840, jinx(), mixed()));
    h.pipeline.push(at(900, jinx(), apHeavy()));
    expect(h.state.history.length).toBeGreaterThan(0);
    h.pipeline.reset();
    expect(h.state.history).toEqual([]);
  });

  it('el registro por partida guarda cada recomendación con motivos, amenaza resumida y fuente, SIN nombres de jugadores', () => {
    const h = harness();
    h.pipeline.push(at(840, jinx(), mixed()));
    h.pipeline.push(at(900, jinx(), apHeavy())); // cambio
    const next = h.state.recommendation!.nextItemId;
    h.pipeline.push(at(960, jinx([...CORE, next]), apHeavy())); // compra
    const keys = (
      h.db.prepare('SELECT DISTINCT game_key FROM rec_log').all() as Array<{ game_key: string }>
    ).map((r) => r.game_key);
    expect(keys).toHaveLength(1);
    const rows = new RecommendationLog(h.db).forGame(keys[0]!);
    expect(rows.map((r) => r.trigger)).toEqual(['inicio', 'cambio', 'compra']);
    expect(rows[0]).toMatchObject({ source: 'heuristic' });
    expect(rows[1]!.reasons.length).toBeGreaterThan(0);
    expect(rows[1]!.threat.tags).toContain('ap_heavy');
    expect(rows.every((r) => r.path.length > 0 && r.reason.length > 0)).toBe(true);
    const raw = JSON.stringify(h.db.prepare('SELECT * FROM rec_log').all());
    expect(raw).not.toMatch(/E-Syndra|E-Karma|E-Lux/); // nada de nombres de jugadores
  });

  it('una partida nueva (reset) abre un registro nuevo', () => {
    const h = harness();
    h.pipeline.push(at(840, jinx(), mixed()));
    h.pipeline.reset();
    h.pipeline.push(at(840, jinx(), mixed()));
    const n = (
      h.db.prepare('SELECT COUNT(DISTINCT game_key) AS n FROM rec_log').get() as { n: number }
    ).n;
    expect(n).toBe(2);
  });
});
