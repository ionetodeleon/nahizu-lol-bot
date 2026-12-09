import type { ChampSelectState, LiveSnapshot, ViewState } from '@lolcoach/shared';
import type { DdragonMaps } from './useDdragon';
import { POSITION_LABEL, mmss } from './format';

/**
 * Título contextual de una sola línea (en lugar de pastillas de fase):
 * en partida `Yone · nivel 11 · min 18:42`; en champ select el campeón y la posición; en el resto, qué está pasando.
 */
export function contextTitle(o: {
  view: ViewState;
  snapshot: LiveSnapshot | null;
  champSelect: ChampSelectState | null;
  maps: DdragonMaps;
}): string {
  switch (o.view) {
    case 'in_game': {
      const me = o.snapshot?.players.find((p) => p.isActive);
      if (!o.snapshot || !me) return 'En partida';
      const name =
        (me.championId !== null && o.maps.champions.get(me.championId)?.name) || me.championName;
      return `${name} · nivel ${o.snapshot.activePlayer.level} · min ${mmss(o.snapshot.gameTime)}`;
    }
    case 'champ_select': {
      const cs = o.champSelect;
      const champ = cs?.myChampionId ? o.maps.champions.get(cs.myChampionId)?.name : undefined;
      const pos = cs?.myPosition ? POSITION_LABEL[cs.myPosition] : undefined;
      return ['Selección de campeones', champ, pos].filter(Boolean).join(' · ');
    }
    case 'loading':
      return 'Cargando la partida';
    case 'post_game':
      return 'Fin de la partida';
    case 'lobby':
      return 'En el lobby';
    default:
      return 'Esperando al cliente de LoL';
  }
}

/** Estado en vivo para la barra superior («En el lobby», «Selección de campeones», «En partida»…). */
export function liveLabel(view: ViewState): string {
  switch (view) {
    case 'in_game':
      return 'En partida';
    case 'champ_select':
      return 'Selección de campeones';
    case 'loading':
      return 'Cargando la partida';
    case 'post_game':
      return 'Fin de la partida';
    case 'lobby':
      return 'En el lobby';
    default:
      return 'Cliente cerrado';
  }
}
