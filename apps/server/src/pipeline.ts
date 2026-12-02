import {
  buildAdvice,
  describeDeviation,
  normalizeItemId,
  createItemIndex,
  diffSnapshots,
  toItemRecommendation,
  type BuildAdvice,
  type Champion,
  type DiffEvent,
  type ItemIndex,
  type LiveSnapshot,
} from '@lolcoach/shared';
import type { DdragonService } from './ddragon/service';
import type { ChampionResolver } from './liveclient/parse';
import type { MetaService } from './meta/provider';
import type { StateStore } from './state';

/**
 * Camino común de los snapshots de la partida (reales o del mock): diff contra el anterior → eventos → estado/WS.
 * Los motores de las fases 4–6 se enchufan acá.
 */
export class GamePipeline {
  private prev: LiveSnapshot | null = null;
  private indexCache: { source: object; index: ItemIndex } | undefined;
  private championsCache: { source: object; map: ReadonlyMap<number, Champion> } | undefined;
  /** Último consejo del motor (lo usará la capa LLM como base). */
  advice: BuildAdvice | null = null;
  private resolverCache: { source: object; resolver: ChampionResolver } | undefined;

  constructor(
    private readonly state: StateStore,
    private readonly ddragon: Pick<DdragonService, 'get'>,
    private readonly locale: string,
    private readonly meta?: MetaService,
    private readonly log?: { warn(o: object, m?: string): void },
  ) {}

  /** Ítems que el catálogo no conoce (ya avisados): se registran una sola vez por id. */
  private readonly unknownItems = new Set<number>();
  /** Lo último que se recomendó (para detectar desvíos cuando el jugador compra otra cosa). */
  private lastNextId: number | null = null;
  private lastBootsId: number | null = null;
  private note: { text: string; until: number } | null = null;

  /** Índice de ítems del parche actual (se reconstruye si Data Dragon se recargó). */
  itemIndex(): ItemIndex | undefined {
    const data = this.ddragon.get(this.locale);
    if (!data) return undefined;
    if (this.indexCache?.source !== data)
      this.indexCache = { source: data, index: createItemIndex(data.items) };
    return this.indexCache.index;
  }

  championResolver(): ChampionResolver | undefined {
    const data = this.ddragon.get(this.locale);
    if (!data) return undefined;
    if (this.resolverCache?.source === data) return this.resolverCache.resolver;
    const byId = new Map(data.champions.map((c) => [c.id.toLowerCase(), c.key]));
    const byName = new Map(data.champions.map((c) => [c.name.toLowerCase(), c.key]));
    const resolver: ChampionResolver = (internal, display) =>
      byId.get(internal.toLowerCase()) ?? byName.get(display.toLowerCase()) ?? null;
    this.resolverCache = { source: data, resolver };
    return resolver;
  }

  private championsByKey(): ReadonlyMap<number, Champion> | undefined {
    const data = this.ddragon.get(this.locale);
    if (!data) return undefined;
    if (this.championsCache?.source !== data)
      this.championsCache = { source: data, map: new Map(data.champions.map((c) => [c.key, c])) };
    return this.championsCache.map;
  }

  /** Avisa (una vez por id) de ítems de la partida que no están en Data Dragon: la UI muestra "ítem desconocido" y acá queda el rastro. */
  private reportUnknownItems(snapshot: LiveSnapshot, index: ItemIndex | undefined): void {
    if (!index) return;
    for (const p of snapshot.players)
      for (const it of p.items) {
        const id = normalizeItemId(it.id);
        if (index.get(id) || this.unknownItems.has(id)) continue;
        this.unknownItems.add(id);
        this.log?.warn(
          { itemId: it.id, champion: p.championName },
          'Ítem de la partida que no está en Data Dragon (se muestra como "ítem desconocido")',
        );
      }
  }

  /** Motor determinístico sobre el snapshot (si Data Dragon todavía no cargó, no hay consejo). */
  private advise(snapshot: LiveSnapshot, events: DiffEvent[]): void {
    const items = this.itemIndex();
    const champions = this.championsByKey();
    this.reportUnknownItems(snapshot, items);
    const me = snapshot.players.find((p) => p.isActive);
    const withMeta = me ? this.meta?.forChampion(me.championId, me.position) : undefined;
    const metaProgress = me ? this.meta?.progressFor(me.championId, me.position) : undefined;
    const prevNext = this.lastNextId;
    const prevBoots = this.lastBootsId;
    this.advice =
      items && champions
        ? buildAdvice({ snapshot, items, champions, meta: withMeta?.provider })
        : null;
    this.lastNextId = this.advice?.next?.item.id ?? null;
    this.lastBootsId = this.advice?.bootsHint?.item.item.id ?? null;

    // Desvío: compró un ítem completo distinto del recomendado → "Compraste X en lugar de Y; siguiente: Z".
    if (items && this.advice) {
      for (const e of events) {
        if (e.type !== 'own_item_bought') continue;
        const text = describeDeviation(
          items.get(normalizeItemId(e.itemId)),
          {
            next: prevNext !== null ? items.get(prevNext) : undefined,
            boots: prevBoots !== null ? items.get(prevBoots) : undefined,
          },
          this.advice.next?.item,
          items,
        );
        this.note = text ? { text, until: snapshot.gameTime + 90 } : null;
      }
    }
    if (this.note && snapshot.gameTime > this.note.until) this.note = null;

    this.state.setThreat(this.advice?.supported ? this.advice.threat : null);
    this.state.setRecommendation(
      this.advice
        ? toItemRecommendation(this.advice, snapshot.gameTime, {
            meta: withMeta?.info ?? null,
            metaProgress: metaProgress ?? null,
            note: this.note?.text ?? null,
          })
        : null,
    );
  }

  push(snapshot: LiveSnapshot): void {
    const events = diffSnapshots(this.prev, snapshot, { items: this.itemIndex() });
    this.prev = snapshot;
    this.state.setSnapshot(snapshot);
    if (events.length > 0) this.state.emitDiff(events);
    this.advise(snapshot, events);
  }

  reset(): void {
    this.prev = null;
    this.advice = null;
    this.lastNextId = null;
    this.lastBootsId = null;
    this.note = null;
    this.state.setSnapshot(null);
    this.state.setRecommendation(null);
    this.state.setThreat(null);
  }
}
