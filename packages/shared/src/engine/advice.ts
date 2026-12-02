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
import { explain } from './explain';
import type { MetaProvider } from './meta';
import { INVENTORY_SLOTS, planPurchase, progressOf, type PurchasePlan } from './purchase';
import { computeThreatProfile, emptyThreatProfile, type EngineContext } from './threat';

export interface EngineInput extends EngineContext {
  snapshot: LiveSnapshot;
  meta?: MetaProvider | undefined;
  /** Cuántas candidatas devolver (las que luego podrá elegir el LLM). */
  topN?: number;
  /** Elección del LLM (ya validada contra las candidatas). Si no es válida para el estado actual, se ignora y queda la heurística. */
  choice?: ItemChoice | undefined;
}

export interface BuildAdvice {
  supported: boolean;
  /** Si `supported` es false: por qué (para mostrarlo). */
  unsupportedReason?: string;
  threat: ThreatProfile;
  role: ChampionRole;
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
  bootsHint: { item: ScoredItem; plan: PurchasePlan } | null;
  /** Orden sugerido: próximo ítem, botas (si faltan) y luego los siguientes legendarios. */
  path: Item[];
  reason: string;
  confidence: number;
  /** Quién decidió el próximo ítem: la heurística o el LLM (eligiendo entre las candidatas). */
  source: RecommendationSource;
}

const unsupported = (reason: string): BuildAdvice => ({
  supported: false,
  unsupportedReason: reason,
  threat: emptyThreatProfile(),
  role: 'hybrid',
  candidates: [],
  boots: [],
  next: null,
  plan: null,
  bootsHint: null,
  path: [],
  reason,
  confidence: 0,
  source: 'heuristic',
});

export const BOOTS_TIME_SEC = 600;

/** Botas de nivel 2 en adelante, o mejoradas por una misión de rol (cualquier ítem de tipo botas que no sea la básica). */
export function isUpgradedBoots(index: ItemIndex, id: number): boolean {
  const i = index.get(id);
  return i?.kind === 'boots' && i.id !== BASIC_BOOTS_ID;
}
export const BASIC_BOOTS_ID = 1001;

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

  const candidates = legendaryCandidates(filter)
    .map((i) => scoreItem(i, ctx))
    .sort(byScore)
    .slice(0, input.topN ?? 6);
  const ownedLegendaries = ownedList.filter((id) => index.get(id)?.kind === 'legendary').length;
  const hasBoots = ownedList.some((id) => isUpgradedBoots(index, id));
  const boots = hasBoots
    ? []
    : bootsCandidates(filter)
        .map((i) => scoreItem(i, ctx))
        .sort(byScore)
        .slice(0, 3);

  // Las botas son un aviso aparte: nunca frenan la build. El próximo ítem es siempre el mejor legendario
  // (solo si no queda ninguno válido, y faltan botas, se sugieren las botas).
  // El LLM solo puede elegir entre las candidatas (legendarios y botas) que el motor ya filtró y puntuó.
  const pool = [...candidates, ...boots];
  const llmPick = input.choice
    ? pool.find((c) => c.item.id === input.choice?.nextItemId)
    : undefined;
  const choice = llmPick ? input.choice : undefined;

  // Las botas son un aviso aparte: nunca frenan la build. El próximo ítem es el mejor legendario
  // (solo si no queda ninguno válido, y faltan botas, se sugieren las botas).
  const next = llmPick ?? candidates[0] ?? boots[0] ?? null;
  const gold = snapshot.activePlayer.currentGold;
  const plan = next ? planPurchase(next.item, ownedList, gold, index, usedSlots, capacity) : null;
  const bootsDue =
    boots.length > 0 && (ownedLegendaries >= 1 || snapshot.gameTime >= BOOTS_TIME_SEC);
  const bootsTop = boots[0];
  const bootsHint =
    bootsDue && bootsTop && bootsTop !== next
      ? {
          item: bootsTop,
          plan: planPurchase(bootsTop.item, ownedList, gold, index, usedSlots, capacity),
        }
      : null;

  // Ruta: próximo ítem, luego (si el LLM la ordenó) su orden válido, y se completa con el orden del motor.
  const path: Item[] = [];
  const addToPath = (item: Item | undefined) => {
    if (!item || path.length >= 6) return;
    if (path.some((p) => p.id === item.id)) return;
    if (path.some((p) => p.passives.some((x) => item.passives.includes(x)))) return;
    path.push(item);
  };
  addToPath(next?.item);
  if (choice) for (const id of choice.pathIds) addToPath(pool.find((c) => c.item.id === id)?.item);
  else if (boots[0] && next !== boots[0]) addToPath(boots[0].item);
  for (const c of candidates) addToPath(c.item);

  const second = (next && candidates.find((c) => c !== next))?.score ?? 0;
  const heuristicConfidence = next
    ? Math.round(Math.min(0.7, Math.max(0.25, 0.35 + (next.score - second) / 100)) * 100) / 100
    : 0;
  const reason = choice
    ? choice.reason
    : next
      ? explain(next, threat)
      : 'No encuentro ítems válidos para tu campeón.';
  return {
    supported: true,
    threat,
    role,
    candidates,
    boots,
    next,
    plan,
    bootsHint,
    path,
    reason,
    confidence: choice
      ? Math.round(Math.min(0.95, Math.max(0, choice.confidence)) * 100) / 100
      : heuristicConfidence,
    source: choice ? 'llm' : 'heuristic',
  };
}

/** Ids que el LLM puede elegir: las candidatas (legendarios) y las botas que el motor ya filtró y puntuó. Nada fuera de esta lista. */
export function allowedChoiceIds(advice: BuildAdvice): number[] {
  return [...new Set([...advice.candidates, ...advice.boots].map((c) => c.item.id))];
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
      }
    : null;
  return {
    nextItemId: advice.next.item.id,
    buyNowIds: advice.plan.buyNow.map((i) => i.id),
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
    note: ex.note ?? null,
  };
}
