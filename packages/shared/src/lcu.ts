import { z } from 'zod';

export const SummonerInfo = z.object({
  summonerId: z.number(),
  puuid: z.string(),
  gameName: z.string(),
  tagLine: z.string(),
  summonerLevel: z.number().int(),
});
export type SummonerInfo = z.infer<typeof SummonerInfo>;

/**
 * Jugador en champ select. A propósito NO lleva nombre: en ranked los nombres están ocultos
 * y no se intenta des-anonimizarlos (regla de Riot).
 */
export const ChampSelectPlayer = z.object({
  cellId: z.number().int(),
  /** 0 = todavía no eligió / oculto. */
  championId: z.number().int(),
  /** Campeón que está "hovereando" (solo equipo propio). */
  championPickIntent: z.number().int(),
  /** top | jungle | middle | bottom | utility | '' */
  position: z.string(),
  isLocalPlayer: z.boolean(),
  /** Ya bloqueó su pick. */
  locked: z.boolean(),
});
export type ChampSelectPlayer = z.infer<typeof ChampSelectPlayer>;

export const ChampSelectState = z.object({
  /** BAN_PICK, FINALIZATION, etc. (timer.phase de la LCU). */
  phase: z.string(),
  localCellId: z.number().int(),
  myTeam: z.array(ChampSelectPlayer),
  theirTeam: z.array(ChampSelectPlayer),
  /** Campeón del jugador local (bloqueado o hover). 0 si no hay. */
  myChampionId: z.number().int(),
  myChampionLocked: z.boolean(),
  myPosition: z.string(),
  /** Rival de línea si ya es visible (misma posición y campeón elegido). */
  laneOpponentChampionId: z.number().int().nullable(),
  bans: z.array(z.number().int()),
});
export type ChampSelectState = z.infer<typeof ChampSelectState>;
