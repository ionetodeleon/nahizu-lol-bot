import { z } from 'zod';
import { GameflowPhase, LiveSnapshot, DiffEvent } from './game';
import { ChampSelectState, SummonerInfo } from './lcu';
import { DraftAdvice } from './draft';
import { MatchupSheet } from './matchup';
import { ScoutedPlayer } from './scouting';
import { Settings } from './settings';
import {
  HistoryEntry,
  ImportResult,
  ItemRecommendation,
  PreGameRecommendation,
  ThreatProfile,
} from './recommendation';

export const ConnectionState = z.enum([
  'connected',
  'connecting',
  'disconnected',
  'disabled',
  'idle',
  'configured',
]);
export type ConnectionState = z.infer<typeof ConnectionState>;

export const ConnectionStatus = z.object({
  lcu: ConnectionState,
  liveApi: ConnectionState,
  riotApi: ConnectionState,
  llm: ConnectionState,
});
export type ConnectionStatus = z.infer<typeof ConnectionStatus>;

/** Por qué una conexión está como está y qué hacer (tooltip de los puntitos y pantalla de Diagnóstico). */
export const ConnectionDetail = z.object({
  reason: z.string(),
  action: z.string().optional(),
});
export type ConnectionDetail = z.infer<typeof ConnectionDetail>;
export const ConnectionDetails = z
  .object({
    lcu: ConnectionDetail,
    liveApi: ConnectionDetail,
    riotApi: ConnectionDetail,
    llm: ConnectionDetail,
  })
  .partial();
export type ConnectionDetails = z.infer<typeof ConnectionDetails>;

/** Mensajes servidor → web por WebSocket. */
export const ServerEvent = z.discriminatedUnion('type', [
  z.object({ type: z.literal('hello'), mock: z.boolean(), ddragonVersion: z.string().nullable() }),
  z.object({
    type: z.literal('connections'),
    status: ConnectionStatus,
    details: ConnectionDetails.optional(),
  }),
  z.object({ type: z.literal('phase'), phase: GameflowPhase }),
  z.object({ type: z.literal('settings'), settings: Settings }),
  z.object({ type: z.literal('summoner'), summoner: SummonerInfo.nullable() }),
  z.object({ type: z.literal('champ_select'), state: ChampSelectState.nullable() }),
  z.object({ type: z.literal('snapshot'), snapshot: LiveSnapshot.nullable() }),
  z.object({ type: z.literal('diff'), events: z.array(DiffEvent) }),
  z.object({
    type: z.literal('item_recommendation'),
    recommendation: ItemRecommendation.nullable(),
  }),
  z.object({ type: z.literal('history'), entries: z.array(HistoryEntry) }),
  z.object({ type: z.literal('threat_profile'), profile: ThreatProfile.nullable() }),
  z.object({
    type: z.literal('pregame_recommendation'),
    recommendation: PreGameRecommendation.nullable(),
  }),
  z.object({ type: z.literal('import_result'), result: ImportResult }),
  /** Coach de draft: bans y picks sugeridos en champ select (`null` = no aplica). */
  z.object({ type: z.literal('draft_advice'), advice: DraftAdvice.nullable() }),
  /** Ficha del matchup contra el rival de línea. */
  z.object({ type: z.literal('matchup_sheet'), sheet: MatchupSheet.nullable() }),
  /** Scouting de los rivales con nombre visible (se completa de a poco a medida que llegan las respuestas de Riot). */
  z.object({ type: z.literal('scouting'), players: z.array(ScoutedPlayer) }),
]);
export type ServerEvent = z.infer<typeof ServerEvent>;

/** Mensajes web → servidor. */
export const ClientCommand = z.discriminatedUnion('type', [
  z.object({ type: z.literal('recalculate') }),
  /** Importa al cliente de LoL: runas, hechizos, item set o todo junto. */
  z.object({ type: z.literal('import'), what: z.enum(['runes', 'spells', 'itemset', 'all']) }),
  /** Activar la importación automática exige `confirmed: true` (la UI lo pide con un diálogo). */
  z.object({
    type: z.literal('set_auto_import'),
    enabled: z.boolean(),
    confirmed: z.boolean().default(false),
  }),
]);
export type ClientCommand = z.infer<typeof ClientCommand>;
