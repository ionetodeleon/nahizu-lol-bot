import {
  buildAdvice,
  describeDeviation,
  normalizeItemId,
  compareCore,
  createItemIndex,
  diffSnapshots,
  toItemRecommendation,
  type BuildAdvice,
  type Champion,
  type DiffEvent,
  type HistoryEntry,
  type ItemIndex,
  type ItemRecommendation,
  type LiveSnapshot,
  type MetaInfo,
  type MetaProvider,
  type LivePlayer,
  type PersonalBadge,
  type SkillHint,
  type SkillKey,
  analyzeGame,
  parseSkillLetters,
  skillAdvice,
} from '@lolcoach/shared';
import type { DdragonService } from './ddragon/service';
import type { ChampionResolver } from './liveclient/parse';
import type { EventAudit } from './liveclient/event-audit';
import { LlmItemAdvisor } from './llm/advisor';
import { GameRecorder } from './postgame/recorder';
import type { PostGameService } from './postgame/service';
import type { RecommendationLog } from './llm/rec-log';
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
    private readonly log?: {
      warn(o: object, m?: string): void;
      info?(o: object, m?: string): void;
    },
    /** Capa LLM (opcional): elige entre las candidatas del motor. Sin ella (o si falla) se usa la heurística. */
    private readonly llm?: LlmItemAdvisor,
    /** Registro por partida de las recomendaciones y sus motivos (opcional). */
    private readonly recLog?: RecommendationLog,
    /** Análisis de fin de partida (opcional): se arma con lo que se fue anotando y se guarda en SQLite. */
    private readonly postgame?: PostGameService,
    /** «Para vos»: ítem del próximo paso y fin de partida (para bajar mis partidas). */
    private readonly personal?: {
      itemBadge(
        championId: number,
        role: string,
        championName: string,
        itemId: number,
        itemName: string,
      ): PersonalBadge | null;
      onGameEnd(): void;
    },
    /** Auditoría de eventos de la Live API (opcional): anota los que no conoce y avisa si falta el de las Larvas. */
    private readonly audit?: EventAudit,
  ) {}

  /** Métricas anónimas: se llama al guardar el análisis de una partida. */
  onAnalyzed?: (info: { mode: string | null; championId: number | null }) => void;

  private readonly recorder = new GameRecorder();

  private lastSnapshot: LiveSnapshot | null = null;
  private history: HistoryEntry[] = [];
  /** Novedades recientes (para decir "porque Syndra compró Zhonya" cuando cambia la recomendación). */
  private recentNews: Array<{ at: number; text: string }> = [];
  private gameKey: string | null = null;
  private lastLogged: { next: number | null; source: string } = { next: null, source: '' };

  /** Ítems que el catálogo no conoce (ya avisados): se registran una sola vez por id. */
  private readonly unknownItems = new Set<number>();
  /** Lo último que se recomendó (para detectar desvíos cuando el jugador compra otra cosa). */
  private lastNextId: number | null = null;
  private lastBootsId: number | null = null;
  /** Objetivo recomendado en el snapshot anterior (histéresis de la build). */
  private lastTarget:
    | {
        itemId: number;
        stage: 'starting' | 'core' | 'boots' | 'situational';
        coreIndex: number | null;
        completed?: number | undefined;
        swapBuyId?: number | undefined;
      }
    | undefined;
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

  /** Texto de las novedades del tick (lo que explica un cambio de recomendación). */
  private collectNews(events: DiffEvent[], items: ItemIndex | undefined, at: number): void {
    const name = (id: number) => items?.get(normalizeItemId(id))?.name ?? 'un ítem';
    for (const e of events) {
      if (e.type === 'enemy_item_bought')
        this.recentNews.push({ at, text: `${e.championName} compró ${name(e.itemId)}` });
      else if (e.type === 'enemy_item_upgraded')
        this.recentNews.push({ at, text: `${e.championName} mejoró ${name(e.fromId)}` });
      else if (e.type === 'own_item_bought')
        this.recentNews.push({ at, text: `compraste ${name(e.itemId)}` });
    }
    this.recentNews = this.recentNews.filter((n) => at - n.at <= 120).slice(-12);
  }

  private readonly comparedCores = new Set<string>();

  /** Una vez por campeón/rol/parche: compara el core real de la meta con la plantilla del arquetipo y lo deja en el log (para ajustar `archetypes.json` con datos). */
  private logCoreComparison(
    championId: number | null,
    position: string,
    meta: { provider: MetaProvider; info: MetaInfo },
    champions: ReadonlyMap<number, Champion>,
  ): void {
    const key = `${championId}|${position}|${meta.info.patch}`;
    if (championId === null || this.comparedCores.has(key)) return;
    this.comparedCores.add(key);
    const core = meta.provider.coreBuild?.({ championKey: championId, position, tags: [] });
    const champion = champions.get(championId);
    if (!core || !champion) {
      this.log?.info?.(
        { champion: champion?.name, patch: meta.info.patch, games: meta.info.games },
        'Meta: sin core confiable para este campeón (se usa la plantilla del arquetipo)',
      );
      return;
    }
    const cmp = compareCore(champion, core.ids);
    const name = (id: number) => this.itemIndex()?.get(id)?.name ?? String(id);
    this.log?.info?.(
      {
        champion: champion.name,
        patch: meta.info.patch,
        games: meta.info.games,
        archetype: cmp.archetype,
        coincidencias: `${cmp.matches}/${cmp.slots.length}`,
        meta: core.ids.map(name),
        plantilla: cmp.slots.map((x) => x.templatePool.slice(0, 3).map(name)),
      },
      cmp.matches === cmp.slots.length
        ? 'Core de la meta = plantilla'
        : 'Core de la meta DISTINTO de la plantilla: revisar archetypes.json',
    );
  }

  /**
   * Motor determinístico sobre el snapshot (si Data Dragon todavía no cargó, no hay consejo). Si hay LLM, este decide entre las candidatas del motor
   * (cuando ya respondió para este estado); mientras tanto, o si falla, vale la heurística.
   */
  private advise(snapshot: LiveSnapshot, events: DiffEvent[]): void {
    const items = this.itemIndex();
    const champions = this.championsByKey();
    this.reportUnknownItems(snapshot, items);
    this.collectNews(events, items, snapshot.gameTime);
    const me = snapshot.players.find((p) => p.isActive);
    const withMeta = me
      ? this.meta?.forChampion(me.championId, me.position, snapshot.gameMode)
      : undefined;
    const metaProgress = me
      ? this.meta?.progressFor(me.championId, me.position, snapshot.gameMode)
      : undefined;
    if (me && withMeta && champions)
      this.logCoreComparison(me.championId, me.position, withMeta, champions);
    const prevNext = this.lastNextId;
    const prevBoots = this.lastBootsId;

    let advice: BuildAdvice | null = null;
    let ai: ItemRecommendation['ai'] = null;
    if (items && champions) {
      const input = {
        snapshot,
        items,
        champions,
        meta: withMeta?.provider,
        previous: this.lastTarget,
        vision: this.state.settings?.visionReminders !== false,
      };
      advice = buildAdvice(input);
      if (!this.llm)
        ai = { state: 'off', message: 'Sin key de IA (⚙ Configuración): uso el motor.' };
      else if (advice.supported && advice.next) {
        const hash = LlmItemAdvisor.hash(advice, snapshot, items);
        if (this.llm.enabled) this.llm.observe({ hash, advice, snapshot, items, champions });
        ai = this.llm.statusFor({ hash, advice });
        const choice = this.llm.enabled ? this.llm.choiceFor(hash) : undefined;
        if (choice) advice = buildAdvice({ ...input, choice });
      }
    }
    this.advice = advice;
    this.lastNextId = advice?.next?.item.id ?? null;
    this.lastTarget =
      advice?.build && advice.next
        ? {
            itemId: advice.next.item.id,
            stage: advice.build.stage,
            coreIndex: advice.build.coreIndex,
            completed: advice.build.completed,
            swapBuyId: advice.swap?.buy.item.id,
          }
        : undefined;
    // Las botas recomendadas: el aviso aparte, o el paso actual si la build está justo en la etapa de botas.
    this.lastBootsId =
      advice?.bootsHint?.item.item.id ??
      (advice?.build?.stage === 'boots' ? (advice.next?.item.id ?? null) : null);

    // Desvío: compró un ítem completo distinto del recomendado → "Compraste X en lugar de Y; siguiente: Z".
    if (items && advice) {
      for (const e of events) {
        if (e.type !== 'own_item_bought') continue;
        const text = describeDeviation(
          items.get(normalizeItemId(e.itemId)),
          {
            next: prevNext !== null ? items.get(prevNext) : undefined,
            boots: prevBoots !== null ? items.get(prevBoots) : undefined,
          },
          advice.next?.item,
          items,
        );
        this.note = text ? { text, until: snapshot.gameTime + 90 } : null;
      }
    }
    if (this.note && snapshot.gameTime > this.note.until) this.note = null;

    this.trackHistory(advice, events, snapshot, prevNext, items);
    this.state.setThreat(advice?.supported ? advice.threat : null);
    const base = advice
      ? toItemRecommendation(advice, snapshot.gameTime, {
          meta: withMeta?.info ?? null,
          metaProgress: metaProgress ?? null,
          note: this.note?.text ?? null,
          ai,
        })
      : null;
    this.state.setRecommendation(
      base
        ? {
            ...base,
            skill: this.skillHint(snapshot, me?.championName, withMeta?.provider),
            personal: this.personalItem(me, base.nextItemId, items),
          }
        : null,
    );
  }

  /** «Para vos» del próximo ítem: solo con partidas propias suficientes y claramente mejor que el promedio (ver `personalBadge`). */
  private personalItem(
    me: LivePlayer | undefined,
    itemId: number,
    items: ItemIndex | undefined,
  ): PersonalBadge | null {
    if (!this.personal || !me || me.championId === null || !me.position) return null;
    if (this.state.settings?.personalBuild === false) return null;
    const name = items?.get(itemId)?.name;
    return name
      ? this.personal.itemBadge(
          me.championId,
          me.position.toUpperCase(),
          me.championName,
          itemId,
          name,
        )
      : null;
  }

  /** Qué habilidad subir (si hay puntos sin gastar y la meta tiene un orden fiable). Apagable en Configuración. */
  private skillHint(
    snapshot: LiveSnapshot,
    championName: string | undefined,
    provider: MetaProvider | undefined,
  ): SkillHint | null {
    if (this.state.settings?.skillReminder === false) return null;
    const plan = provider?.skillPlan?.();
    if (!plan) return null;
    const ranks: Partial<Record<SkillKey, number>> = {};
    for (const k of ['Q', 'W', 'E', 'R'] as const) {
      const v = snapshot.activePlayer.abilityRanks[k];
      if (typeof v === 'number') ranks[k] = v;
    }
    return skillAdvice({
      level: snapshot.activePlayer.level,
      ranks,
      order: parseSkillLetters(plan.order),
      start: parseSkillLetters(plan.start),
      games: plan.games,
      ...(championName ? { championName } : {}),
    });
  }

  /** Historial ("min 14: cambió a X porque …") y registro por partida (SQLite) de cada recomendación relevante. */
  private trackHistory(
    advice: BuildAdvice | null,
    events: DiffEvent[],
    snapshot: LiveSnapshot,
    prevNext: number | null,
    items: ItemIndex | undefined,
  ): void {
    const nextId = advice?.next?.item.id ?? null;
    if (!advice || !advice.supported || nextId === null) return;
    const boughtPrev = events.some(
      (e) => e.type === 'own_item_bought' && normalizeItemId(e.itemId) === prevNext,
    );
    let trigger = '';
    if (prevNext !== null && nextId !== prevNext && !boughtPrev) {
      const because = this.recentNews.at(-1)?.text ?? advice.reason;
      const entry: HistoryEntry = {
        at: snapshot.gameTime,
        fromId: prevNext,
        toId: nextId,
        because,
        source: advice.source,
      };
      this.history = [entry, ...this.history].slice(0, 20);
      this.state.setHistory(this.history);
      trigger = 'cambio';
    } else if (events.some((e) => e.type === 'own_item_bought')) trigger = 'compra';
    else if (this.lastLogged.next === null) trigger = 'inicio';
    else if (this.lastLogged.source !== advice.source) trigger = 'fuente';
    if (!trigger || !this.recLog) {
      this.lastLogged = { next: nextId, source: advice.source };
      return;
    }
    this.recorder.addRec(snapshot.gameTime, nextId, advice.reason);
    this.gameKey ??= this.recLog.newGameKey();
    try {
      this.recLog.add({
        gameKey: this.gameKey,
        at: snapshot.gameTime,
        gold: snapshot.activePlayer.currentGold,
        trigger,
        nextItem: nextId,
        path: advice.path.map((i) => i.id),
        source: advice.source,
        reason: advice.reason,
        reasons: advice.next?.reasons ?? [],
        threat: {
          damage: advice.threat.damage,
          tags: advice.threat.tags,
          mainThreat: advice.threat.mainThreat,
          laneOpponent: advice.threat.laneOpponent,
        },
        meta: null,
      });
    } catch (err) {
      this.log?.warn({ err: String(err) }, 'No pude guardar el registro de la recomendación');
    }
    void items;
    this.lastLogged = { next: nextId, source: advice.source };
  }

  push(snapshot: LiveSnapshot): void {
    const events = diffSnapshots(this.prev, snapshot, { items: this.itemIndex() });
    this.audit?.observe(snapshot);
    this.prev = snapshot;
    this.lastSnapshot = snapshot;
    this.state.setSnapshot(snapshot);
    if (events.length > 0) this.state.emitDiff(events);
    this.recorder.push(snapshot, events);
    this.advise(snapshot, events);
  }

  /** Recalcula con el último snapshot (p. ej. cuando llegó una respuesta del LLM), sin esperar al próximo. */
  refresh(): void {
    if (this.lastSnapshot) this.advise(this.lastSnapshot, []);
  }

  /** Botón "Recalcular": vuelve a consultar al LLM YA con el estado actual (sin debounce ni límite de 20 s). Sin LLM no hace nada. */
  recalculate(): void {
    this.llm?.recalculate();
  }

  /** Fin de la partida: arma y guarda el análisis (si la partida fue de verdad, no un simulacro de unos segundos). */
  private finalizeGame(): void {
    const record = this.recorder.finish();
    const idx = this.itemIndex();
    if (!record || !this.postgame || !idx) return;
    try {
      const analysis = analyzeGame(record, {
        ref: this.postgame.refFor(record.role),
        itemName: (id) => idx.get(normalizeItemId(id))?.name ?? 'un ítem',
        isCompleted: (id) => {
          const k = idx.get(normalizeItemId(id))?.kind;
          return k === 'legendary' || k === 'boots';
        },
      });
      this.postgame.save(analysis);
      this.onAnalyzed?.({
        mode: this.lastSnapshot?.gameMode ?? null,
        championId: record.championId,
      });
    } catch (err) {
      this.log?.warn({ err: String(err) }, 'No pude armar el análisis de la partida');
    }
  }

  reset(): void {
    const hadGame = this.lastSnapshot !== null;
    this.finalizeGame();
    if (hadGame) this.personal?.onGameEnd();
    this.prev = null;
    this.lastSnapshot = null;
    this.advice = null;
    this.lastNextId = null;
    this.lastBootsId = null;
    this.lastTarget = undefined;
    this.note = null;
    this.history = [];
    this.recentNews = [];
    this.gameKey = null;
    this.lastLogged = { next: null, source: '' };
    this.llm?.reset();
    this.state.setSnapshot(null);
    this.state.setRecommendation(null);
    this.state.setThreat(null);
    this.state.setHistory([]);
  }
}
