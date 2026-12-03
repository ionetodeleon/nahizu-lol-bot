import type { Champion, Item } from '../ddragon';
import type { LiveSnapshot } from '../game';
import { supportsRecommendations, unsupportedReason } from '../gamemode';
import { normalizeItemId, type ItemIndex } from '../items';
import type {
  ItemChoice,
  ItemRecommendation,
  MetaInfo,
  MetaProgress,
  RecommendationSource,
  ThreatProfile,
} from '../recommendation';
import {
  bootsCandidates,
  byScore,
  championRole,
  legendaryCandidates,
  scoreItem,
  type ChampionRole,
  type ScoredItem,
} from './candidates';
import { ARCHETYPES } from './archetypes';
import {
  DEFAULT_BUILD_CONFIG,
  type PreviousTarget,
  bootsFor,
  conditionMet,
  planBuild,
  type BuildConfig,
  type BuildPlan,
} from './build-plan';
import { visionPlan, type VisionPlan } from '../vision';
import { explain } from './explain';
import type { MetaProvider } from './meta';
import {
  CONTROL_WARD_ID,
  HEALTH_POTION_ID,
  INVENTORY_SLOTS,
  planPurchase,
  progressOf,
  type PurchasePlan,
} from './purchase';
import { computeThreatProfile, emptyThreatProfile, type EngineContext } from './threat';
import { count } from '../plural';

export interface EngineInput extends EngineContext {
  snapshot: LiveSnapshot;
  meta?: MetaProvider | undefined;
  /** Cuántas candidatas devolver (las que luego podrá elegir el LLM). */
  topN?: number;
  /** Ajustes de la estructura de build (excepciones, camino empezado…). */
  buildConfig?: BuildConfig;
  /** Lo que se recomendaba en el snapshot anterior: da histéresis (no cambia de objetivo por una diferencia chica). */
  previous?: PreviousTarget | undefined;
  /** Recordatorios de visión (Guardián de control, amuleto): `false` los apaga. Por defecto activos. */
  vision?: boolean | undefined;
  /** Elección del LLM (ya validada contra las candidatas). Si no es válida para el estado actual, se ignora y queda la heurística. */
  choice?: ItemChoice | undefined;
}

/** Intercambio con la build completa: vender `sell` y comprar `buy`. */
export interface Swap {
  sell: Item;
  buy: ScoredItem;
  /** Cuánto mejora el puntaje contra la partida actual. */
  delta: number;
  /** Oro que falta para comprarlo (contando lo que devuelve la venta). */
  goldMissing: number;
  /** Costo de la compra y lo que devuelve vender. */
  cost: number;
  refund: number;
  /** Motivo en es_MX ("el 70% del daño rival es mágico"). */
  reason: string;
}

/** Mejora mínima de puntaje para sugerir un intercambio (para no cambiar de idea todo el tiempo); con histéresis si ya se sugería. */
export const SWAP_MIN_DELTA = 15;
export const SWAP_KEEP_DELTA = 8;
/** Lo que devuelve la tienda al vender. */
export const SELL_RATIO = 0.7;
const ELIXIR_BY_ROLE: Record<string, number> = { ad: 2140, ap: 2139, tank: 2138 };

export interface BuildAdvice {
  supported: boolean;
  /** Si `supported` es false: por qué (para mostrarlo). */
  unsupportedReason?: string;
  threat: ThreatProfile;
  role: ChampionRole;
  /** Visión: amuleto a cambiar (el Guardián de control va dentro de `plan.extras`). */
  vision: VisionPlan | null;
  /** Mejores legendarios, ordenados. */
  candidates: ScoredItem[];
  /** Mejores botas (vacío si ya tenés). */
  boots: ScoredItem[];
  next: ScoredItem | null;
  plan: PurchasePlan | null;
  /**
   * Aviso aparte "te faltan botas": NO reemplaza al próximo ítem ni frena el resto de la build.
   * `null` si ya tenés botas (incluidas las mejoradas por una misión de rol) o todavía es temprano.
   */
  bootsHint: { item: ScoredItem; plan: PurchasePlan; sell: Item | null } | null;
  /** Build completa (6 ítems terminados): no hay «próximo ítem», solo un posible intercambio. */
  complete: boolean;
  /** Mejor intercambio (vender uno y comprar otro) si mejora CLARAMENTE contra la partida actual; `null` si no vale la pena. */
  swap: Swap | null;
  /** Build completa y sin intercambio, con oro de sobra: consumibles que convienen (Guardián de control, elixir). */
  spare: { gold: number; items: Item[] } | null;
  /** Orden sugerido: próximo ítem, botas (si faltan) y luego los siguientes legendarios. */
  path: Item[];
  reason: string;
  confidence: number;
  /** Estructura de la build: etapa (iniciales, core, botas, situacionales), arquetipo, fuente del core y opciones del paso actual. */
  build: BuildPlan | null;
  /** Quién decidió el próximo ítem: la heurística o el LLM (eligiendo entre las candidatas). */
  source: RecommendationSource;
}

const unsupported = (reason: string): BuildAdvice => ({
  supported: false,
  unsupportedReason: reason,
  threat: emptyThreatProfile(),
  role: 'hybrid',
  vision: null,
  candidates: [],
  boots: [],
  next: null,
  plan: null,
  bootsHint: null,
  complete: false,
  swap: null,
  spare: null,
  build: null,
  path: [],
  reason,
  confidence: 0,
  source: 'heuristic',
});

export const BOOTS_TIME_SEC = 600;

/** Botas de nivel 2 en adelante, o mejoradas por una misión de rol (cualquier ítem de tipo botas que no sea la básica). */
export function isUpgradedBoots(index: ItemIndex, id: number): boolean {
  return index.isUpgradedBoots(id);
}
export { BASIC_BOOTS_ID } from '../items';

/**
 * Motor determinístico: del snapshot de la partida a un próximo ítem, qué comprar ya con el oro y el resto de la build.
 * Pura y sin red: es la base y el respaldo cuando el LLM no está disponible.
 */
export function buildAdvice(input: EngineInput): BuildAdvice {
  const { snapshot, champions, items: index, meta } = input;
  if (!supportsRecommendations(snapshot.gameMode, snapshot.mapNumber))
    return unsupported(unsupportedReason(snapshot.gameMode));
  const me = snapshot.players.find((p) => p.isActive);
  if (!me) return unsupported('No encuentro tu campeón en la partida.');

  const champion: Champion | undefined =
    me.championId !== null ? champions.get(me.championId) : undefined;
  const role = championRole(champion);
  const threat = computeThreatProfile(snapshot, input);

  const ownedList = me.items.flatMap((i) =>
    Array<number>(Math.max(1, i.count)).fill(normalizeItemId(i.id)),
  );
  const ownedIds = new Set(ownedList);
  // Espacios usados: todo lo que no sea el amuleto de visión. Si hay más de 6 (un espacio extra que da alguna misión), la capacidad se ajusta.
  const usedSlots = me.items.filter(
    (i) => index.get(normalizeItemId(i.id))?.kind !== 'trinket',
  ).length;
  const capacity = Math.max(INVENTORY_SLOTS, usedSlots);
  const ctx = {
    role,
    threat,
    championKey: me.championId,
    position: me.position,
    meta,
    progress: (item: Item) => progressOf(item, ownedList, index),
  };
  const filter = { championId: champion?.id, role, ownedIds, index };
  const score = (item: Item) => scoreItem(item, ctx);
  const fresh = (item: Item) => scoreItem(item, { ...ctx, progress: () => 0 });

  // Candidatas puntuadas contra la composición: de acá salen los SITUACIONALES (ítems 4 a 6) y las botas. El core no depende de la composición.
  // Los condicionales (Dominik: armadura; Recordatorio Mortal: curación…) solo aparecen si la composición lo pide.
  const scoredLegendaries = legendaryCandidates(filter)
    .filter((i) => {
      const c = ARCHETYPES.condicionales[String(i.id)];
      return !c || conditionMet(c, threat);
    })
    .map(score)
    .sort(byScore);
  const ownedLegendaries = ownedList.filter((id) => index.get(id)?.kind === 'legendary').length;
  const hasBoots = ownedList.some((id) => isUpgradedBoots(index, id));
  // Botas: la de por defecto del arquetipo; Mercurio / Punteras solo como cambio situacional con umbrales claros.
  const boots = hasBoots
    ? []
    : bootsFor({
        champion,
        index,
        threat,
        boots: bootsCandidates(filter).map(score).sort(byScore),
        score,
        meta,
        query: { championKey: me.championId ?? 0, position: me.position, tags: threat.tags },
      }).slice(0, 3);

  const build = planBuild({
    champion,
    role,
    position: me.position,
    ownedList,
    index,
    gold: snapshot.activePlayer.currentGold,
    gameTime: snapshot.gameTime,
    threat,
    score,
    situational: scoredLegendaries,
    boots,
    championKey: me.championId,
    meta,
    previous: input.previous,
    config: input.buildConfig ?? DEFAULT_BUILD_CONFIG,
  });

  // Candidatos situacionales: ya salen de la meta del campeón (o del pool del arquetipo) y ordenados por la composición.
  const candidates = build.situational.slice(0, input.topN ?? 6);

  // El LLM solo elige entre las opciones del paso actual de la estructura (nunca la reemplaza).
  const llmPick = input.choice
    ? build.options.find((c) => c.item.id === input.choice?.nextItemId)
    : undefined;
  const choice = llmPick ? input.choice : undefined;

  const next = llmPick ?? build.options[0] ?? candidates[0] ?? boots[0] ?? null;
  const gold = snapshot.activePlayer.currentGold;
  // Aviso aparte de botas (nunca frena la build): con el primer legendario o pasados los 10 min.
  const bootsDue =
    boots.length > 0 &&
    (ownedLegendaries >= 1 || snapshot.gameTime >= BOOTS_TIME_SEC) &&
    build.stage !== 'starting';
  // Ruta: el próximo ítem, el orden del LLM (si lo hubo, dentro de lo permitido) y el resto de la estructura.
  const path: Item[] = [];
  const addToPath = (item: Item | undefined) => {
    if (!item || path.length >= 6) return;
    if (path.some((p) => p.id === item.id)) return;
    if (path.some((p) => p.passives.some((x) => item.passives.includes(x)))) return;
    path.push(item);
  };
  addToPath(next?.item);
  if (choice)
    for (const id of choice.pathIds)
      addToPath([...build.options, ...candidates, ...boots].find((c) => c.item.id === id)?.item);
  for (const it of build.rest) addToPath(it);
  for (const c of candidates) addToPath(c.item);

  // Visión: Guardián de control y amuleto por posición (umbrales editables; se apaga con `input.vision = false`).
  const vision = visionPlan({
    position: me.position,
    gameTime: snapshot.gameTime,
    level: snapshot.activePlayer.level,
    ownedIds,
    enabled: input.vision !== false,
  });
  // Qué comprar ahora (búsqueda exacta, ver `planPurchase`): el resto de la build define qué NO vender y con qué seguir si sobra oro.
  const plan = next
    ? build.stage === 'starting'
      ? startingPlan(build, index, gold)
      : planPurchase(next.item, ownedList, gold, index, usedSlots, capacity, {
          threat,
          keepIds: path.map((p) => p.id),
          next: path.filter((p) => p.id !== next.item.id).slice(0, 2),
          wantWard: vision.wantWard,
          wantPotion: snapshot.gameTime < 900 && !ownedIds.has(HEALTH_POTION_ID),
        })
    : null;

  // Botas pendientes (aviso aparte): con el inventario lleno hay que decir qué vender para meterlas, o no pedirlas si no conviene.
  const bootsTop = boots[0];
  let bootsHint: BuildAdvice['bootsHint'] = null;
  if (bootsDue && bootsTop && bootsTop !== next) {
    const bplan = planPurchase(bootsTop.item, ownedList, gold, index, usedSlots, capacity, {
      keepIds: path.map((p) => p.id),
    });
    const full = usedSlots >= capacity;
    if (!full || bplan.sell)
      bootsHint = { item: bootsTop, plan: bplan, sell: full ? bplan.sell : null };
  }

  // Build completa: 6 ítems terminados (legendarios y botas). No hay «próximo ítem»: solo un intercambio si mejora claramente.
  const finished = ownedList.filter(
    (id) => index.get(id)?.kind === 'legendary' || isUpgradedBoots(index, id),
  );
  const complete = finished.length >= capacity;
  let swap: Swap | null = null;
  let spare: BuildAdvice['spare'] = null;
  if (complete) {
    const coreIds = new Set(build.coreIds);
    const sellable = [...new Set(ownedList)]
      .map((id) => index.get(id))
      .filter(
        (it): it is Item =>
          !!it && it.kind === 'legendary' && !coreIds.has(it.id) && !isUpgradedBoots(index, it.id),
      )
      // Sin «progreso de componentes»: un ítem que ya tenés puntuaría +40 por tenerlo, y eso no dice si conviene conservarlo.
      .map((it) => ({ item: it, score: fresh(it).score }));
    const keepBefore = input.previous?.stage === 'situational' ? input.previous.itemId : null;
    let top: { sell: Item; buy: ScoredItem; delta: number } | null = null;
    for (const c of scoredLegendaries) {
      if (ownedIds.has(c.item.id)) continue;
      const need = c.item.id === keepBefore ? SWAP_KEEP_DELTA : SWAP_MIN_DELTA;
      for (const o of sellable) {
        const delta = fresh(c.item).score - o.score;
        if (delta < need) continue;
        // No se puede tener dos ítems con la misma pasiva única (salvo que el que se vende sea el que choca).
        const others = ownedList.filter((id) => id !== o.item.id).map((id) => index.get(id));
        if (others.some((x) => x?.passives.some((p) => c.item.passives.includes(p)))) continue;
        if (!top || delta > top.delta) top = { sell: o.item, buy: c, delta };
      }
    }
    if (top) {
      const refund = Math.floor(top.sell.goldTotal * SELL_RATIO);
      const cost = top.buy.item.goldTotal;
      const why = explain(top.buy, threat).replace(/\.$/, '');
      swap = {
        ...top,
        cost,
        refund,
        goldMissing: Math.max(0, cost - refund - gold),
        reason: why.charAt(0).toLowerCase() + why.slice(1),
      };
    } else {
      // Sin cambios que valgan la pena: si sobra oro, un Guardián de control o un elixir.
      const wanted = [CONTROL_WARD_ID, ELIXIR_BY_ROLE[role]].flatMap((id) => {
        const it = id ? index.get(id) : undefined;
        return it && it.goldTotal <= gold ? [it] : [];
      });
      spare = wanted.length > 0 ? { gold, items: wanted } : null;
    }
  }

  const second =
    (next && build.options.find((c) => c !== next))?.score ??
    candidates.find((c) => c !== next)?.score ??
    0;
  const heuristicConfidence = next
    ? build.stage === 'situational' || build.stage === 'boots'
      ? Math.round(Math.min(0.7, Math.max(0.25, 0.35 + (next.score - second) / 100)) * 100) / 100
      : build.coreSource === 'meta'
        ? 0.8
        : 0.6
    : 0;
  const reason = choice
    ? choice.reason
    : next
      ? stageReason(build, next, threat, champion?.name)
      : 'No encuentro ítems válidos para tu campeón.';
  return {
    supported: true,
    threat,
    role,
    vision,
    candidates,
    boots,
    next,
    plan,
    bootsHint,
    complete,
    swap,
    spare,
    build,
    path,
    reason,
    confidence: choice
      ? Math.round(Math.min(0.95, Math.max(0, choice.confidence)) * 100) / 100
      : heuristicConfidence,
    source: choice ? 'llm' : 'heuristic',
  };
}

const ORDINAL = ['primer', 'segundo', 'tercer'];
const pct = (x: number) => `${Math.round(x * 100)}%`;

/** Motivo en es_MX según la etapa de la build (el core no se justifica con la composición; los situacionales y las botas sí). */
export function stageReason(
  build: BuildPlan,
  next: ScoredItem,
  threat: ThreatProfile,
  championName?: string,
): string {
  if (build.exception) return build.exception;
  const note = build.notes[0] ? ` ${build.notes[0]}` : '';
  switch (build.stage) {
    case 'starting':
      return `Ítems iniciales de ${build.archetype.label}: ${build.options.map((o) => o.item.name).join(' + ')}.`;
    case 'core': {
      const ord = ORDINAL[(build.coreIndex ?? 1) - 1] ?? 'siguiente';
      const origin = build.metaCore
        ? `lo que más gana${championName ? ` con ${championName}` : ''} en el parche (${pct(build.metaCore.winrate)} en ${count(build.metaCore.games, 'partida', 'partidas')})`
        : `típico de ${build.archetype.label} (plantilla)`;
      return `${ord.charAt(0).toUpperCase()}${ord.slice(1)} ítem core, ${origin}.${note}`;
    }
    case 'boots':
      return `Botas: ${explain(next, threat)}`;
    case 'situational':
      return explain(next, threat);
  }
}

/** Plan de compra de los ítems iniciales (con el oro del minuto 0 entran, p. ej., Espada de Doran + poción). */
function startingPlan(build: BuildPlan, index: ItemIndex, gold: number): PurchasePlan {
  const list = build.startingIds.map((id) => index.get(id)).filter((i): i is Item => !!i);
  const total = list.reduce((a, i) => a + i.goldTotal, 0);
  return {
    targetId: list[0]?.id ?? 0,
    completionCost: total,
    goldMissing: Math.max(0, total - gold),
    buyNow: list,
    leftover: Math.max(0, gold - total),
    inventoryFull: false,
    ownedComponents: [],
    extras: [],
    sell: null,
  };
}

/** Ids que el LLM puede elegir: SOLO las opciones del paso actual de la estructura de build (core, botas o situacionales). Nada fuera de esta lista. */
export function allowedChoiceIds(advice: BuildAdvice): number[] {
  return [...new Set((advice.build?.options ?? []).map((c) => c.item.id))];
}

/** Errores de una elección del LLM contra la lista permitida (vacío = válida). */
export function choiceErrors(choice: ItemChoice, allowed: readonly number[]): string[] {
  const ok = new Set(allowed);
  const errors: string[] = [];
  if (!ok.has(choice.nextItemId))
    errors.push(`nextItemId ${choice.nextItemId} no está en la lista de candidatas`);
  for (const id of choice.pathIds)
    if (!ok.has(id)) errors.push(`pathIds contiene ${id}, que no está en la lista de candidatas`);
  if (new Set(choice.pathIds).size !== choice.pathIds.length)
    errors.push('pathIds tiene ids repetidos');
  return errors;
}

export interface RecommendationExtras {
  /** Estado de la IA para este paso (la calcula el servidor; el motor no sabe de LLM). */
  ai?: ItemRecommendation['ai'];
  /** Estadísticas reales usadas (o `null`). */
  meta?: MetaInfo | null;
  /** Cuántas partidas hay contra la muestra mínima (para mostrar "Meta: 12/30"). */
  metaProgress?: MetaProgress | null;
  /** Aviso de desvío: "Compraste X en lugar de Y; siguiente: Z". */
  note?: string | null;
}

/** Convierte el consejo en el formato de la recomendación que viaja a la UI. */
export function toItemRecommendation(
  advice: BuildAdvice,
  gameTime: number,
  extras: RecommendationExtras | MetaInfo | null = {},
): ItemRecommendation | null {
  if (!advice.next || !advice.plan) return null;
  // (Compatibilidad: antes el tercer parámetro era directamente el `MetaInfo`.)
  const ex: RecommendationExtras = extras && 'patch' in extras ? { meta: extras } : (extras ?? {});
  const boots = advice.bootsHint
    ? {
        itemId: advice.bootsHint.item.item.id,
        goldMissing: advice.bootsHint.plan.goldMissing,
        affordable: advice.bootsHint.plan.goldMissing === 0,
        sellId: advice.bootsHint.sell?.id ?? null,
      }
    : null;
  const swap = advice.swap
    ? {
        sellId: advice.swap.sell.id,
        buyId: advice.swap.buy.item.id,
        goldMissing: advice.swap.goldMissing,
        cost: advice.swap.cost,
        refund: advice.swap.refund,
        reason: advice.swap.reason,
      }
    : null;
  return {
    complete: advice.complete,
    swap,
    spare: advice.spare
      ? { gold: advice.spare.gold, itemIds: advice.spare.items.map((i) => i.id) }
      : null,
    // Con la build completa no hay «próximo ítem»: nada que comprar ni vender salvo el intercambio.
    nextItemId: advice.complete && swap ? swap.buyId : advice.next.item.id,
    buyNowIds: advice.complete ? [] : advice.plan.buyNow.map((i) => i.id),
    buyExtraIds: advice.complete ? [] : advice.plan.extras.map((i) => i.id),
    vision: advice.vision?.trinket
      ? { trinketId: advice.vision.trinket.id, level: advice.vision.trinket.level }
      : null,
    leftover: Math.round(advice.plan.leftover),
    sellId: advice.complete ? null : (advice.plan.sell?.id ?? null),
    pathIds: advice.path.map((i) => i.id),
    reason: advice.reason.slice(0, 400),
    confidence: advice.confidence,
    source: advice.source,
    goldMissing: advice.plan.goldMissing,
    completionCost: advice.plan.completionCost,
    gameTime,
    meta: ex.meta ?? null,
    metaProgress: ex.metaProgress ?? null,
    boots,
    note: ex.note ?? advice.build?.notes[0] ?? null,
    stage: advice.build?.stage ?? 'situational',
    coreIndex: advice.build?.coreIndex ?? null,
    archetype: advice.build?.archetype.label ?? null,
    coreSource: advice.build?.coreSource ?? null,
    exception: advice.build?.exception ?? null,
    startingIds: advice.build?.stage === 'starting' ? advice.build.startingIds : [],
    // Muestra de la meta detrás de cada paso: la UI muestra la `n` y marca "dato preliminar" si es chica.
    sample: advice.build?.sample ?? null,
    coreSteps: advice.build?.coreSteps ?? null,
    bootsSource: advice.build?.bootsSource ?? null,
    situationalSource: advice.build?.situationalSource ?? null,
    slot: advice.build?.slot ?? null,
    slotOptions: advice.build?.slotStats ?? null,
    ai: ex.ai ?? null,
  };
}
