import {
  appendEvents,
  type ChampSelectState,
  type ConnectionDetails,
  type ConnectionStatus,
  type DiffEvent,
  type DraftAdvice,
  type GameflowPhase,
  type HistoryEntry,
  type ImportResult,
  type ItemRecommendation,
  type LiveSnapshot,
  type MatchupSheet,
  type PreGameRecommendation,
  type ScoutedPlayer,
  type ServerEvent,
  type Settings,
  type SummonerInfo,
  type ThreatProfile,
} from '@lolcoach/shared';

/** Evento del diff con un número de orden (clave estable para la lista). */
export type LoggedEvent = DiffEvent & { seq: number };
export const MAX_EVENTS = 40;

export interface ServerState {
  /** WebSocket hacia nuestro server (no es la LCU). */
  serverUp: boolean;
  mock: boolean;
  ddragonVersion: string | null;
  connections: ConnectionStatus | null;
  /** Motivo y qué hacer por conexión (tooltips). */
  connectionDetails: ConnectionDetails;
  phase: GameflowPhase;
  summoner: SummonerInfo | null;
  champSelect: ChampSelectState | null;
  snapshot: LiveSnapshot | null;
  recommendation: ItemRecommendation | null;
  threat: ThreatProfile | null;
  settings: Settings | null;
  /** Runas, hechizos e item set recomendados durante el champ select. */
  pregame: PreGameRecommendation | null;
  draft: DraftAdvice | null;
  matchup: MatchupSheet | null;
  /** Último aviso de importación al cliente (manual o automática). */
  importResult: ImportResult | null;
  /** Scouting de los rivales con nombre visible (se completa de a poco). */
  scouting: ScoutedPlayer[];
  /** Cambios de recomendación ("min 14: cambió a X porque …"), el más reciente primero. */
  history: HistoryEntry[];
  /** Más reciente primero. Se borra al terminar la partida. */
  events: LoggedEvent[];
}

export const INITIAL: ServerState = {
  serverUp: false,
  mock: false,
  ddragonVersion: null,
  connections: null,
  connectionDetails: {},
  phase: 'None',
  summoner: null,
  champSelect: null,
  snapshot: null,
  recommendation: null,
  threat: null,
  settings: null,
  pregame: null,
  draft: null,
  matchup: null,
  importResult: null,
  scouting: [],
  history: [],
  events: [],
};

/** Aplica un evento del server al estado (puro: lo usa el hook y el generador de escenas del tour). `seq` numera los eventos del diff. */
export function applyServerEvent(
  s: ServerState,
  ev: ServerEvent,
  nextSeq: () => number,
): ServerState {
  switch (ev.type) {
    case 'hello':
      return { ...s, mock: ev.mock, ddragonVersion: ev.ddragonVersion };
    case 'connections':
      return { ...s, connections: ev.status, connectionDetails: ev.details ?? {} };
    case 'phase':
      return { ...s, phase: ev.phase };
    case 'summoner':
      return { ...s, summoner: ev.summoner };
    case 'champ_select':
      return { ...s, champSelect: ev.state };
    case 'snapshot':
      return { ...s, snapshot: ev.snapshot, events: ev.snapshot ? s.events : [] };
    case 'item_recommendation':
      return { ...s, recommendation: ev.recommendation };
    case 'history':
      return { ...s, history: ev.entries };
    case 'settings':
      return { ...s, settings: ev.settings };
    case 'matchup_sheet':
      return { ...s, matchup: ev.sheet };
    case 'draft_advice':
      return { ...s, draft: ev.advice };
    case 'pregame_recommendation':
      return { ...s, pregame: ev.recommendation };
    case 'scouting':
      return { ...s, scouting: ev.players };
    case 'import_result':
      return { ...s, importResult: ev.result };
    case 'threat_profile':
      return { ...s, threat: ev.profile };
    case 'diff':
      return {
        ...s,
        // Subidas de nivel seguidas se funden en una sola ("del 8 al 18").
        events: appendEvents(
          s.events,
          ev.events.map((e) => ({ ...e, seq: nextSeq() })),
        ).slice(0, MAX_EVENTS),
      };
    default:
      return s;
  }
}
