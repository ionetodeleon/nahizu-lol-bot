import type { ConnectionState } from './events';
import type { GameflowPhase } from './game';

/** Pantalla que muestra la UI. */
export const VIEW_STATES = [
  'client_closed',
  'lobby',
  'champ_select',
  'loading',
  'in_game',
  'post_game',
] as const;
export type ViewState = (typeof VIEW_STATES)[number];

export const VIEW_LABEL: Record<ViewState, string> = {
  client_closed: 'Cliente cerrado',
  lobby: 'En el lobby',
  champ_select: 'Selección de campeones',
  loading: 'Cargando partida',
  in_game: 'En partida',
  post_game: 'Fin de la partida',
};

/** Deriva la pantalla a partir del estado de la LCU y la fase de gameflow. */
export function deriveViewState(lcu: ConnectionState | undefined, phase: GameflowPhase): ViewState {
  if (lcu !== 'connected') return 'client_closed';
  switch (phase) {
    case 'ChampSelect':
      return 'champ_select';
    case 'GameStart':
      return 'loading';
    case 'InProgress':
    case 'Reconnect':
      return 'in_game';
    case 'WaitingForStats':
    case 'PreEndOfGame':
    case 'EndOfGame':
      return 'post_game';
    default:
      return 'lobby';
  }
}
