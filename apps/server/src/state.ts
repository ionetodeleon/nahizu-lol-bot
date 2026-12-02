import type {
  ChampSelectState,
  ConnectionState,
  ConnectionStatus,
  DiffEvent,
  GameflowPhase,
  LiveSnapshot,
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
  phase: GameflowPhase = 'None';
  summoner: SummonerInfo | null = null;
  champSelect: ChampSelectState | null = null;
  snapshot: LiveSnapshot | null = null;

  constructor(config: Config) {
    this.connections = initialConnections(config);
    this.hub.broadcast({ type: 'connections', status: this.connections }, true);
    this.hub.broadcast({ type: 'phase', phase: this.phase }, true);
    this.hub.broadcast({ type: 'summoner', summoner: null }, true);
    this.hub.broadcast({ type: 'champ_select', state: null }, true);
    this.hub.broadcast({ type: 'snapshot', snapshot: null }, true);
  }

  setConnection(key: keyof ConnectionStatus, state: ConnectionState): void {
    if (this.connections[key] === state) return;
    this.connections = { ...this.connections, [key]: state };
    this.hub.broadcast({ type: 'connections', status: this.connections }, true);
  }

  setPhase(phase: GameflowPhase): void {
    this.phase = phase;
    this.hub.broadcast({ type: 'phase', phase }, true);
  }

  setSummoner(summoner: SummonerInfo | null): void {
    this.summoner = summoner;
    this.hub.broadcast({ type: 'summoner', summoner }, true);
  }

  setChampSelect(state: ChampSelectState | null): void {
    this.champSelect = state;
    this.hub.broadcast({ type: 'champ_select', state }, true);
  }

  setSnapshot(snapshot: LiveSnapshot | null): void {
    this.snapshot = snapshot;
    this.hub.broadcast({ type: 'snapshot', snapshot }, true);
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
    };
  }
}
