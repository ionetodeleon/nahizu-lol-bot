import type { Champion, Item } from '../ddragon';
import type { LiveSnapshot } from '../game';
import { supportsRecommendations, unsupportedReason } from '../gamemode';
import { normalizeItemId } from '../items';
import type { ItemRecommendation, MetaInfo, ThreatProfile } from '../recommendation';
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
import { planPurchase, progressOf, type PurchasePlan } from './purchase';
import { computeThreatProfile, emptyThreatProfile, type EngineContext } from './threat';

export interface EngineInput extends EngineContext {
  snapshot: LiveSnapshot;
  meta?: MetaProvider | undefined;
  /** Cuántas candidatas devolver (las que luego podrá elegir el LLM). */
  topN?: number;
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
  /** Orden sugerido: próximo ítem, botas (si faltan) y luego los siguientes legendarios. */
  path: Item[];
  reason: string;
  confidence: number;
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
  path: [],
  reason,
  confidence: 0,
});

export const BOOTS_TIME_SEC = 600;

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
  const usedSlots = me.items.filter((i) => i.slot < 6).length;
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
  const hasBoots = ownedList.some((id) => {
    const i = index.get(id);
    return i?.kind === 'boots' && i.goldTotal >= 900;
  });
  const boots = hasBoots
    ? []
    : bootsCandidates(filter)
        .map((i) => scoreItem(i, ctx))
        .sort(byScore)
        .slice(0, 3);

  const wantBoots =
    boots.length > 0 && (ownedLegendaries >= 1 || snapshot.gameTime >= BOOTS_TIME_SEC);
  const next = (wantBoots ? boots[0] : candidates[0]) ?? candidates[0] ?? boots[0] ?? null;
  const plan = next
    ? planPurchase(next.item, ownedList, snapshot.activePlayer.currentGold, index, usedSlots)
    : null;

  const path: Item[] = [];
  if (next) path.push(next.item);
  if (boots[0] && next !== boots[0]) path.push(boots[0].item);
  for (const c of candidates) {
    if (path.length >= 6) break;
    if (
      !path.some((p) => p.id === c.item.id) &&
      !path.some((p) => p.passives.some((x) => c.item.passives.includes(x)))
    )
      path.push(c.item);
  }

  const second = (next && candidates.find((c) => c !== next))?.score ?? 0;
  const confidence = next
    ? Math.round(Math.min(0.7, Math.max(0.25, 0.35 + (next.score - second) / 100)) * 100) / 100
    : 0;
  const reason = next ? explain(next, threat) : 'No encuentro ítems válidos para tu campeón.';
  return { supported: true, threat, role, candidates, boots, next, plan, path, reason, confidence };
}

/** Convierte el consejo en el formato de la recomendación que viaja a la UI. */
export function toItemRecommendation(
  advice: BuildAdvice,
  gameTime: number,
  meta?: MetaInfo | null,
): ItemRecommendation | null {
  if (!advice.next || !advice.plan) return null;
  return {
    nextItemId: advice.next.item.id,
    buyNowIds: advice.plan.buyNow.map((i) => i.id),
    pathIds: advice.path.map((i) => i.id),
    reason: advice.reason.slice(0, 400),
    confidence: advice.confidence,
    source: 'heuristic',
    goldMissing: advice.plan.goldMissing,
    completionCost: advice.plan.completionCost,
    gameTime,
    meta: meta ?? null,
  };
}
