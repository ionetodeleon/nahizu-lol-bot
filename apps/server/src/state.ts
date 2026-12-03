import type {
  ChampSelectState,
  DraftAdvice,
  MatchupSheet,
  ConnectionState,
  ConnectionDetail,
  ConnectionDetails,
  ConnectionStatus,
  DiffEvent,
  GameflowPhase,
  HistoryEntry,
  ImportResult,
  ScoutedPlayer,
  ItemRecommendation,
  PreGameRecommendation,
  ThreatProfile,
  LiveSnapshot,
  Settings,
  SummonerInfo,
} from '@lolcoach/shared';
import type { Config } from './config';
import { Hub } from './hub';

export function initialConnections(config: Config): ConnectionStatus {
  return {
    lcu: config.mock ? 'disabled' : 'disconnected',
    liveApi: config.mock ? 'disabled' : 'idle',
    riotApi: config.riotApiKey ? 'configured' : 'disabled',
    llm: config.llmApiKey ? 'configured' : 'disabled',
  };
}

/** Estado vivo de la app. Cada cambio se difunde por el hub (y se reenvía a clientes nuevos). */
export class StateStore {
  readonly hub = new Hub();
  connections: ConnectionStatus;
  /** Motivo y acción de cada conexión (tooltips y Diagnóstico). */
  connectionDetails: ConnectionDetails = {};
  phase: GameflowPhase = 'None';
  summoner: SummonerInfo | null = null;
  champSelect: ChampSelectState | null = null;
  snapshot: LiveSnapshot | null = null;
  recommendation: ItemRecommendation | null = null;
  history: HistoryEntry[] = [];
  threat: ThreatProfile | null = null;

  settings: Settings | null = null;
  pregame: PreGameRecommendation | null = null;
  importResult: ImportResult | null = null;
  scouting: ScoutedPlayer[] = [];
  /** Se llama con cada snapshot nuevo (`null` = terminó la partida). */
  snapshotListener: ((s: LiveSnapshot | null) => void) | undefined;
  /** Se llama en cada cambio del champ select (ya enriquecido). */
  champSelectListener: ((s: ChampSelectState | null) => void) | undefined;

  constructor(config: Config) {
    this.connections = initialConnections(config);
    this.hub.broadcast(
      { type: 'connections', status: this.connections, details: this.connectionDetails },
      true,
    );
    this.hub.broadcast({ type: 'phase', phase: this.phase }, true);
    this.hub.broadcast({ type: 'summoner', summoner: null }, true);
    this.hub.broadcast({ type: 'champ_select', state: null }, true);
    this.hub.broadcast({ type: 'snapshot', snapshot: null }, true);
    this.hub.broadcast({ type: 'item_recommendation', recommendation: null }, true);
    this.hub.broadcast({ type: 'threat_profile', profile: null }, true);
    this.hub.broadcast({ type: 'history', entries: [] }, true);
  }

  setSettings(settings: Settings): void {
    this.settings = settings;
    this.hub.broadcast({ type: 'settings', settings }, true);
  }

  setConnection(
    key: keyof ConnectionStatus,
    state: ConnectionState,
    detail?: ConnectionDetail | null,
  ): void {
    const before = this.connectionDetails[key];
    // `detail` ausente = no cambia el motivo; `null` = lo borra.
    const nextDetail = detail === undefined ? before : (detail ?? undefined);
    const same =
      this.connections[key] === state &&
      before?.reason === nextDetail?.reason &&
      before?.action === nextDetail?.action;
    if (same) return;
    this.connections = { ...this.connections, [key]: state };
    const details = { ...this.connectionDetails };
    if (nextDetail) details[key] = nextDetail;
    else delete details[key];
    this.connectionDetails = details;
    this.hub.broadcast(
      { type: 'connections', status: this.connections, details: this.connectionDetails },
      true,
    );
  }

  setPhase(phase: GameflowPhase): void {
    this.phase = phase;
    this.hub.broadcast({ type: 'phase', phase }, true);
  }

  setSummoner(summoner: SummonerInfo | null): void {
    this.summoner = summoner;
    this.hub.broadcast({ type: 'summoner', summoner }, true);
  }

  /** Completa la sesión de champ select con los roles estimados (se enchufa desde `index.ts`; sin esto queda tal cual llegó). */
  champSelectEnricher: ((s: ChampSelectState) => ChampSelectState) | undefined;

  setChampSelect(raw: ChampSelectState | null): void {
    const state = raw && this.champSelectEnricher ? this.champSelectEnricher(raw) : raw;
    this.champSelect = state;
    this.hub.broadcast({ type: 'champ_select', state }, true);
    this.champSelectListener?.(state);
  }

  matchup: MatchupSheet | null = null;

  setMatchup(sheet: MatchupSheet | null): void {
    this.matchup = sheet;
    this.hub.broadcast({ type: 'matchup_sheet', sheet }, true);
  }

  draft: DraftAdvice | null = null;

  setDraft(advice: DraftAdvice | null): void {
    this.draft = advice;
    this.hub.broadcast({ type: 'draft_advice', advice }, true);
  }

  setPreGame(recommendation: PreGameRecommendation | null): void {
    this.pregame = recommendation;
    this.hub.broadcast({ type: 'pregame_recommendation', recommendation }, true);
  }

  /** Aviso de una importación (manual o automática). No es sticky: es un aviso puntual. */
  setImportResult(result: ImportResult): void {
    this.importResult = result;
    this.hub.broadcast({ type: 'import_result', result });
  }

  setScouting(players: ScoutedPlayer[]): void {
    this.scouting = players;
    this.hub.broadcast({ type: 'scouting', players }, true);
  }

  setSnapshot(snapshot: LiveSnapshot | null): void {
    this.snapshot = snapshot;
    this.hub.broadcast({ type: 'snapshot', snapshot }, true);
    this.snapshotListener?.(snapshot);
  }

  setRecommendation(recommendation: ItemRecommendation | null): void {
    this.recommendation = recommendation;
    this.hub.broadcast({ type: 'item_recommendation', recommendation }, true);
  }

  setHistory(entries: HistoryEntry[]): void {
    this.history = entries;
    this.hub.broadcast({ type: 'history', entries }, true);
  }

  setThreat(profile: ThreatProfile | null): void {
    this.threat = profile;
    this.hub.broadcast({ type: 'threat_profile', profile }, true);
  }

  /** Eventos del diff: no son sticky (un cliente nuevo no necesita el pasado). */
  emitDiff(events: DiffEvent[]): void {
    this.hub.broadcast({ type: 'diff', events });
  }

  toJSON() {
    return {
      connections: this.connections,
      phase: this.phase,
      summoner: this.summoner,
      champSelect: this.champSelect,
      snapshot: this.snapshot,
      settings: this.settings,
      recommendation: this.recommendation,
      threat: this.threat,
    };
  }
}
