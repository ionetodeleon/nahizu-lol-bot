import {
  buildAdvice,
  createItemIndex,
  diffSnapshots,
  toItemRecommendation,
  type BuildAdvice,
  type Champion,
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
  ) {}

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

  /** Motor determinístico sobre el snapshot (si Data Dragon todavía no cargó, no hay consejo). */
  private advise(snapshot: LiveSnapshot): void {
    const items = this.itemIndex();
    const champions = this.championsByKey();
    const me = snapshot.players.find((p) => p.isActive);
    const withMeta = me ? this.meta?.forChampion(me.championId, me.position) : undefined;
    this.advice =
      items && champions
        ? buildAdvice({ snapshot, items, champions, meta: withMeta?.provider })
        : null;
    this.state.setThreat(this.advice?.supported ? this.advice.threat : null);
    this.state.setRecommendation(
      this.advice ? toItemRecommendation(this.advice, snapshot.gameTime, withMeta?.info) : null,
    );
  }

  push(snapshot: LiveSnapshot): void {
    const events = diffSnapshots(this.prev, snapshot, { items: this.itemIndex() });
    this.prev = snapshot;
    this.state.setSnapshot(snapshot);
    if (events.length > 0) this.state.emitDiff(events);
    this.advise(snapshot);
  }

  reset(): void {
    this.prev = null;
    this.advice = null;
    this.state.setSnapshot(null);
    this.state.setRecommendation(null);
    this.state.setThreat(null);
  }
}
