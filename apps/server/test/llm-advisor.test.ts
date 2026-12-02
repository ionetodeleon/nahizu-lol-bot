import { describe, expect, it, vi } from 'vitest';
import { buildAdvice, type ItemChoice } from '@lolcoach/shared';
import { LlmItemAdvisor } from '../src/llm/advisor';
import {
  LlmAuthError,
  LlmError,
  LlmQuotaError,
  LlmValidationError,
  type LlmClient,
} from '../src/llm/client';
import { buildUserPrompt, relevantStateHash, responseJsonSchema } from '../src/llm/prompt';
import {
  CHAMPION_MAP,
  CHAMPS,
  INDEX,
  player,
  snapshot,
} from '../../../packages/shared/test/helpers/catalog';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const log = { info: vi.fn(), warn: vi.fn(), debug: vi.fn() };

/** Jinx con el core de su plantilla ya armado (Infinito, Berserker, Dominik, Recordatorio): lo que sigue son situacionales, con opciones entre las que el LLM puede elegir. */
const CORE = [3031, 3006, 3036, 3033];
const jinx = (ids: number[] = CORE) => player({ champ: CHAMPS.Jinx!, ids, position: 'bottom' });
const foe = (c: keyof typeof CHAMPS, ids: number[] = []) => player({ champ: CHAMPS[c]!, ids });
const enemies = (extra: number[] = []) => [
  foe('Karma'),
  foe('Evelynn', [3089]),
  foe('Syndra', [3089, ...extra]),
  foe('Veigar'),
  foe('Lux'),
];
const input = (snap: ReturnType<typeof snapshot>) => {
  const advice = buildAdvice({ snapshot: snap, items: INDEX, champions: CHAMPION_MAP, topN: 8 });
  return {
    hash: relevantStateHash(advice, snap, INDEX),
    advice,
    snapshot: snap,
    items: INDEX,
    champions: CHAMPION_MAP,
  };
};

type Handler = (
  args: Parameters<LlmClient['chatJson']>[0],
  n: number,
) => Promise<ItemChoice> | ItemChoice;

/** Cliente falso que emula lo que hace el real: valida la respuesta con el `validate` del llamador. */
function stubClient(handler: Handler) {
  let n = 0;
  const calls: Array<{ at: number; user: string; allowed: number[] }> = [];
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
      n++;
      const allowed = (args.jsonSchema as { properties: { nextItemId: { enum: number[] } } })
        .properties.nextItemId.enum;
      calls.push({ at: Date.now(), user: args.user, allowed });
      const data = await handler(args, n);
      const problems = args.validate?.(data as never) ?? [];
      if (problems.length) throw new LlmValidationError('inválida', problems);
      return { data, usage: { promptTokens: 1000, completionTokens: 50 } };
    }),
  };
  return { client: client as unknown as LlmClient, calls, raw: client };
}
const pick = (
  advice: ReturnType<typeof input>['advice'],
  i: number,
  over: Partial<ItemChoice> = {},
): ItemChoice => ({
  nextItemId: advice.build!.options[i]!.item.id,
  pathIds: [],
  reason: 'Elegido por el LLM.',
  confidence: 0.8,
  ...over,
});

describe('LlmItemAdvisor', () => {
  it('cada llamada queda en el log (info) con disparo, etapa, elegido, motivo, latencia, tokens y reintentos', async () => {
    log.info.mockClear();
    const a = input(snapshot(jinx(), enemies(), { time: 900 }));
    const { client } = stubClient(() => pick(a.advice, 0, { reason: 'Hay mucho daño mágico.' }));
    const adv = new LlmItemAdvisor({ client, log, debounceMs: 5, minIntervalMs: 0 });
    adv.observe(a);
    await sleep(60);
    const call = log.info.mock.calls.find((c) => c[1] === 'LLM: elección recibida')!;
    expect(call[0]).toMatchObject({
      disparo: 'automático',
      etapa: 'situational',
      motivo: 'Hay mucho daño mágico.',
      tokens: { entrada: 1000, salida: 50 },
      reintentos: 0,
    });
    expect(typeof (call[0] as { latenciaMs: number }).latenciaMs).toBe('number');
    expect(adv.statusFor(a)).toMatchObject({
      state: 'used',
      tokens: { prompt: 1000, completion: 50 },
    });
  });

  it('estados: esperando antes de llamar, no hace falta con una opción, fallida con el motivo, apagada si rechazan la key', async () => {
    const a = input(snapshot(jinx(), enemies(), { time: 900 }));
    const failing = stubClient(() => {
      throw new LlmError('503 sin servicio');
    });
    const adv = new LlmItemAdvisor({
      client: failing.client,
      log,
      debounceMs: 30,
      minIntervalMs: 0,
    });
    adv.observe(a);
    expect(adv.statusFor(a).state).toBe('waiting');
    await sleep(80);
    expect(adv.statusFor(a)).toMatchObject({ state: 'failed' });
    expect(adv.statusFor(a).message).toMatch(/503/);
    const single = input(snapshot(jinx([3031]), enemies(), { time: 900 }));
    expect(adv.statusFor(single).state).toBe('not_needed');
    const denied = stubClient(() => {
      throw new LlmAuthError('401');
    });
    const adv2 = new LlmItemAdvisor({
      client: denied.client,
      log,
      debounceMs: 5,
      minIntervalMs: 0,
    });
    adv2.observe(a);
    await sleep(60);
    expect(adv2.statusFor(a)).toMatchObject({ state: 'off' });
    expect(adv2.enabled).toBe(false);
  });

  it('ids de la ruta fuera de la lista se DESCARTAN: la respuesta no se tira por eso (solo el ítem elegido debe estar en la lista)', async () => {
    const a = input(snapshot(jinx(), enemies(), { time: 900 }));
    const ids = a.advice.build!.options.map((o) => o.item.id);
    const { client } = stubClient(() =>
      pick(a.advice, 0, { pathIds: [ids[1]!, 999_999, ids[1]!, ids[0]!] }),
    );
    const adv = new LlmItemAdvisor({ client, log, debounceMs: 5, minIntervalMs: 0 });
    adv.observe(a);
    await sleep(60);
    expect(adv.choiceFor(a.hash)?.pathIds).toEqual([ids[1]]); // sin repetidos, sin el elegido y sin ids ajenos
  });

  it('con una sola opción en la etapa (botas por defecto) no llama al LLM: el motor ya decidió', async () => {
    const early = input(snapshot(jinx([3031]), enemies(), { time: 900 })); // paso de botas: solo la de por defecto
    expect(early.advice.build?.stage).toBe('boots');
    expect(early.advice.build?.options).toHaveLength(1);
    const { client, calls } = stubClient(() => pick(early.advice, 0));
    const adv = new LlmItemAdvisor({ client, log, debounceMs: 5, minIntervalMs: 0 });
    adv.observe(early);
    await sleep(40);
    expect(calls).toHaveLength(0);
  });

  it('el prompt lleva la etapa de la build y las candidatas son las opciones de esa etapa', () => {
    const adv = input(snapshot(jinx(), enemies(), { time: 900 }));
    const p = JSON.parse(buildUserPrompt(adv)) as {
      etapa: { nombre: string; origenDelCore: string };
      candidatas: Array<{ id: number }>;
    };
    expect(p.etapa.nombre).toBe('situational');
    expect(p.candidatas.map((c) => c.id)).toEqual(adv.advice.build!.options.map((o) => o.item.id));
  });

  it('debounce: varios cambios seguidos producen UNA sola llamada, con el último estado', async () => {
    const s1 = input(snapshot(jinx(), enemies(), { time: 900 }));
    const s2 = input(snapshot(jinx(), enemies([3157]), { time: 901 }));
    const s3 = input(snapshot(jinx(), enemies([3157, 3135]), { time: 902 }));
    const { client, calls } = stubClient(() => pick(s3.advice, 0));
    const adv = new LlmItemAdvisor({ client, log, debounceMs: 60, minIntervalMs: 0 });
    const t0 = Date.now();
    adv.observe(s1);
    await sleep(15);
    adv.observe(s2);
    await sleep(15);
    adv.observe(s3);
    await sleep(160);
    expect(calls).toHaveLength(1);
    expect(calls[0]!.at - t0).toBeGreaterThanOrEqual(85); // 60 ms desde el ÚLTIMO cambio
    expect(adv.choiceFor(s3.hash)).toBeDefined();
    expect(adv.choiceFor(s1.hash)).toBeUndefined();
  });

  it('caché por hash: el mismo estado relevante no vuelve a llamar (aunque cambien el oro y el tiempo)', async () => {
    const a = input(snapshot(jinx(), enemies(), { gold: 500, time: 900 }));
    const same = input(snapshot(jinx(), enemies(), { gold: 2500, time: 960 })); // otro oro y tiempo, mismo estado relevante
    expect(same.hash).toBe(a.hash);
    const { client, calls } = stubClient(() => pick(a.advice, 1));
    const adv = new LlmItemAdvisor({ client, log, debounceMs: 10, minIntervalMs: 0 });
    adv.observe(a);
    await sleep(80);
    adv.observe(same);
    await sleep(80);
    expect(calls).toHaveLength(1);
    expect(adv.choiceFor(a.hash)?.nextItemId).toBe(a.advice.build!.options[1]!.item.id);
  });

  it('máximo una llamada cada 20 s (aquí, cada 150 ms): un cambio dentro del intervalo espera', async () => {
    const a = input(snapshot(jinx(), enemies(), { time: 900 }));
    const b = input(snapshot(jinx(), enemies([3157]), { time: 905 }));
    const { client, calls } = stubClient((_a, n) => pick((n === 1 ? a : b).advice, 0));
    const adv = new LlmItemAdvisor({ client, log, debounceMs: 10, minIntervalMs: 150 });
    adv.observe(a);
    await sleep(40);
    adv.observe(b); // llega a los ~40 ms: la 2.ª llamada no puede salir antes de los 150 ms de la 1.ª
    await sleep(60);
    expect(calls).toHaveLength(1);
    await sleep(200);
    expect(calls).toHaveLength(2);
    expect(calls[1]!.at - calls[0]!.at).toBeGreaterThanOrEqual(140);
  });

  it('"Recalcular" llama YA: sin debounce, sin esperar el intervalo y sin usar la caché', async () => {
    const a = input(snapshot(jinx(), enemies(), { time: 900 }));
    const { client, calls } = stubClient((_a, n) =>
      pick(a.advice, n === 1 ? 0 : 2, { reason: `llamada ${n}` }),
    );
    const adv = new LlmItemAdvisor({ client, log, debounceMs: 10, minIntervalMs: 10_000 });
    adv.observe(a);
    await sleep(60);
    expect(adv.choiceFor(a.hash)?.reason).toBe('llamada 1');
    adv.recalculate();
    await sleep(40);
    expect(calls).toHaveLength(2);
    expect(adv.choiceFor(a.hash)?.reason).toBe('llamada 2'); // reemplaza la anterior
  });

  it('una falla puntual (429, red, respuesta inválida) deja la heurística y no rompe: sin elección, avisa por log y no insiste de inmediato', async () => {
    const a = input(snapshot(jinx(), enemies(), { time: 900 }));
    const status: string[] = [];
    const { client, calls } = stubClient(() => {
      throw new LlmError('429');
    });
    const adv = new LlmItemAdvisor({
      client,
      log,
      debounceMs: 10,
      minIntervalMs: 120,
      onStatus: (s) => status.push(s),
    });
    adv.observe(a);
    await sleep(50);
    expect(adv.choiceFor(a.hash)).toBeUndefined();
    expect(adv.enabled).toBe(true);
    expect(status).toEqual(['connecting', 'connected']); // la IA sigue "conectada": fue una falla puntual
    adv.observe(a); // se vuelve a intentar, pero respetando el intervalo
    await sleep(40);
    expect(calls).toHaveLength(1);
    await sleep(200);
    expect(calls).toHaveLength(2);
  });

  it('una elección con ids fuera de la lista se descarta (nunca llega a la UI)', async () => {
    const a = input(snapshot(jinx(), enemies(), { time: 900 }));
    const { client } = stubClient(() => ({
      nextItemId: 424_242,
      pathIds: [],
      reason: 'Inventado por el modelo.',
      confidence: 0.9,
    }));
    const adv = new LlmItemAdvisor({ client, log, debounceMs: 10, minIntervalMs: 0 });
    adv.observe(a);
    await sleep(60);
    expect(adv.choiceFor(a.hash)).toBeUndefined();
  });

  it('key rechazada (401): se desactiva, avisa "disconnected" y no vuelve a llamar', async () => {
    const a = input(snapshot(jinx(), enemies(), { time: 900 }));
    const status: string[] = [];
    const { client, calls } = stubClient(() => {
      throw new LlmAuthError('401');
    });
    const adv = new LlmItemAdvisor({
      client,
      log,
      debounceMs: 10,
      minIntervalMs: 0,
      onStatus: (s) => status.push(s),
    });
    adv.observe(a);
    await sleep(50);
    expect(adv.enabled).toBe(false);
    expect(status.at(-1)).toBe('disconnected');
    adv.observe(input(snapshot(jinx(), enemies([3157]), { time: 950 })));
    await sleep(60);
    expect(calls).toHaveLength(1);
  });

  it('si el estado cambió mientras esperaba la respuesta, consulta el estado nuevo apenas termina', async () => {
    const a = input(snapshot(jinx(), enemies(), { time: 900 }));
    const b = input(snapshot(jinx(), enemies([3157]), { time: 905 }));
    const { client, calls } = stubClient(async (_a, n) => {
      if (n === 1) await sleep(70);
      return pick((n === 1 ? a : b).advice, 0);
    });
    const adv = new LlmItemAdvisor({ client, log, debounceMs: 10, minIntervalMs: 0 });
    adv.observe(a);
    await sleep(30);
    adv.observe(b); // la 1.ª sigue en vuelo
    await sleep(200);
    expect(calls).toHaveLength(2);
    expect(adv.choiceFor(a.hash)).toBeDefined(); // la vieja queda guardada, pero la UI pide la del hash actual
    expect(adv.choiceFor(b.hash)).toBeDefined();
  });

  it('avisa por onResult cuando llega una respuesta (para recalcular sin esperar al próximo snapshot)', async () => {
    const a = input(snapshot(jinx(), enemies(), { time: 900 }));
    const onResult = vi.fn();
    const { client } = stubClient(() => pick(a.advice, 0));
    const adv = new LlmItemAdvisor({ client, log, debounceMs: 10, minIntervalMs: 0, onResult });
    adv.observe(a);
    await sleep(60);
    expect(onResult).toHaveBeenCalledTimes(1);
  });

  it('al terminar la partida loguea llamadas, tokens y costo estimado, y limpia la caché', async () => {
    const a = input(snapshot(jinx(), enemies(), { time: 900 }));
    const info = vi.fn();
    const { client } = stubClient(() => pick(a.advice, 0));
    const adv = new LlmItemAdvisor({
      client,
      log: { ...log, info },
      debounceMs: 10,
      minIntervalMs: 0,
      pricePerMillion: { input: 0.15, output: 0.6 },
    });
    adv.observe(a);
    await sleep(60);
    adv.reset();
    const summary = info.mock.calls.find((c) => c[1] === 'LLM: resumen de la partida')![0];
    expect(summary).toMatchObject({
      llamadas: 1,
      tokensEntrada: 1000,
      tokensSalida: 50,
      cayoALaHeuristica: 0,
      costoUSD: 0.0002,
    });
    expect(adv.choiceFor(a.hash)).toBeUndefined();
  });
});

describe('prompt para el LLM', () => {
  const snap = snapshot(jinx(), enemies(), { gold: 1240, time: 14 * 60 });
  const adv = input(snap);

  it('el schema limita los ids a las candidatas y botas (enum): el proveedor no puede devolver otro', () => {
    const schema = responseJsonSchema([3031, 3156]) as {
      properties: Record<string, { enum?: number[]; items?: { enum: number[] } }>;
      required: string[];
    };
    expect(schema.properties.nextItemId!.enum).toEqual([3031, 3156]);
    expect(schema.properties.pathIds!.items!.enum).toEqual([3031, 3156]);
    expect(schema.required).toEqual(['nextItemId', 'pathIds', 'reason', 'confidence']);
  });

  it('la entrada es compacta y trae minuto, campeón, oro, ítems propios, enemigos, amenaza y candidatas con id, nombre es_MX y puntaje', () => {
    const p = JSON.parse(buildUserPrompt(adv)) as {
      minuto: number;
      oro: number;
      campeon: { nombre: string };
      itemsPropios: string[];
      enemigos: Array<{ campeon: string; items: string[] }>;
      amenaza: { danoMagico: number };
      candidatas: unknown[];
    };
    expect(p.minuto).toBe(14);
    expect(p.oro).toBe(1240);
    expect(p.campeon.nombre).toBe('Jinx');
    expect(p.itemsPropios).toContain('Grebas del Berserker');
    expect(p.enemigos).toHaveLength(5);
    expect(p.enemigos.find((e) => e.campeon === 'Syndra')?.items).toContain(
      'Sombrero Mortífero de Rabadon',
    );
    expect(p.amenaza.danoMagico).toBeGreaterThan(0.5);
    expect(p.candidatas.length).toBeGreaterThanOrEqual(3);
    expect(p.candidatas[0]).toMatchObject({
      id: expect.any(Number),
      nombre: expect.any(String),
      puntaje: expect.any(Number),
      motivos: expect.any(Array),
    });
    expect(JSON.stringify(p).length).toBeLessThan(6000);
  });

  it('no filtra nombres de jugadores (solo campeones)', () => {
    expect(buildUserPrompt(adv)).not.toMatch(/E-Syndra|E-Karma/); // los nombres de jugador del helper llevan "E-"
  });

  it('las estadísticas de la meta viajan con winrate y partidas cuando existen', () => {
    const meta = {
      itemStat: (id: number) =>
        id === adv.advice.build!.options[0]!.item.id
          ? { winrate: 0.612, games: 412, reliable: true, baseWinrate: 0.5 }
          : undefined,
    };
    const withMeta = buildAdvice({
      snapshot: snap,
      items: INDEX,
      champions: CHAMPION_MAP,
      topN: 8,
      meta,
    });
    const p = JSON.parse(
      buildUserPrompt({ advice: withMeta, snapshot: snap, items: INDEX, champions: CHAMPION_MAP }),
    ) as { candidatas: Array<{ id: number; meta: unknown }> };
    const top = p.candidatas.find((c) => c.id === adv.advice.build!.options[0]!.item.id)!;
    expect(top.meta).toEqual({ winrate: 0.612, partidas: 412 });
  });

  it('el hash ignora oro/nivel/tiempo pero cambia cuando cambian ítems propios, de un enemigo o las candidatas', () => {
    const h = (s: ReturnType<typeof snapshot>) => input(s).hash;
    const base = h(snapshot(jinx(), enemies(), { gold: 100, time: 600 }));
    expect(h(snapshot(jinx(), enemies(), { gold: 3000, time: 900 }))).toBe(base);
    expect(h(snapshot(jinx(), enemies([3157]), { time: 900 }))).not.toBe(base); // un enemigo compró
    expect(h(snapshot(jinx([...CORE, 3156]), enemies(), { time: 900 }))).not.toBe(base); // yo compré
    expect(h(snapshot(jinx([...CORE, 2003, 3340]), enemies(), { time: 900 }))).toBe(base); // pociones/amuleto no cuentan
  });
});

describe('tope de IA del acceso compartido', () => {
  it('avisa con discreción, no se apaga ni vuelve a consultar hasta que se renueve, y la app sigue con el motor', async () => {
    const MSG = 'Llegaste al límite de IA de hoy, seguís con recomendaciones del motor.';
    const a = input(snapshot(jinx(), enemies(), { time: 900 }));
    const quota = stubClient(() => {
      throw new LlmQuotaError(MSG, 3600);
    });
    let t = 1_000_000;
    const adv = new LlmItemAdvisor({
      client: quota.client,
      log,
      debounceMs: 5,
      minIntervalMs: 0,
      now: () => t,
    });
    adv.observe(a);
    await sleep(60);
    expect(adv.statusFor(a)).toEqual({ state: 'off', message: MSG });
    expect(adv.enabled).toBe(true); // no se apagó para siempre
    const calls = quota.raw.chatJson.mock.calls.length;
    adv.observe(input(snapshot(jinx(), enemies([3157]), { time: 960 })));
    adv.recalculate();
    await sleep(40);
    expect(quota.raw.chatJson.mock.calls.length).toBe(calls); // no insiste
    t += 3_700_000; // se renovó
    adv.observe(input(snapshot(jinx(), enemies([3157]), { time: 1020 })));
    await sleep(60);
    expect(quota.raw.chatJson.mock.calls.length).toBeGreaterThan(calls);
  });
});
