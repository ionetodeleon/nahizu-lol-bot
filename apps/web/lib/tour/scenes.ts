import type { ServerState } from '@/lib/serverState';
import type { SceneId } from './chapters';
import raw from './scenes.generated.json';

/** Estados reales tomados del simulador (`apps/server/scripts/gen-tour-scenes.ts`). */
const SCENES = raw as unknown as Record<string, Partial<ServerState>>;

/**
 * Durante el tour la app real se dibuja con el estado de una escena (sin tocar tu cliente ni tu partida): mismos componentes, datos de ejemplo.
 * Se conservan tus ajustes (así «Probalo» cambia el preset de verdad) y la versión de Data Dragon (para los íconos).
 */
export function applyScene(live: ServerState, scene: SceneId): ServerState {
  const base: ServerState = {
    ...live,
    serverUp: true,
    connections: { lcu: 'connected', liveApi: 'connected', riotApi: 'connected', llm: 'connected' },
    champSelect: null,
    snapshot: null,
    recommendation: null,
    threat: null,
    pregame: null,
    draft: null,
    matchup: null,
    importResult: null,
    scouting: [],
    history: [],
    events: [],
    summoner: {
      summonerId: 1,
      puuid: 'tour',
      gameName: 'Invocador',
      tagLine: 'LAS',
      summonerLevel: 100,
    },
    phase: 'Lobby',
  };
  if (scene === 'lobby') return base;
  const s = SCENES[scene] ?? {};
  return {
    ...base,
    ...s,
    // Tu configuración y tu versión de Data Dragon mandan.
    settings: live.settings,
    ddragonVersion: live.ddragonVersion ?? s.ddragonVersion ?? null,
    connections: base.connections,
    serverUp: true,
    summoner: base.summoner,
  };
}
