import { z } from 'zod';

export const SummonerInfo = z.object({
  summonerId: z.number(),
  puuid: z.string(),
  gameName: z.string(),
  tagLine: z.string(),
  summonerLevel: z.number().int(),
  /** Ícono de invocador (Data Dragon `profileicon/{id}.png`). */
  profileIconId: z.number().int().optional(),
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

/** Rol inferido de un enemigo (la LCU no lo da en normales/ranked hasta que empieza la partida). */
export const InferredEnemyRole = z.object({
  cellId: z.number().int(),
  championId: z.number().int(),
  role: z.string(),
  /** 0–1: probabilidad de ese rol, considerando todas las asignaciones posibles. */
  confidence: z.number(),
  alternatives: z.array(z.object({ role: z.string(), confidence: z.number() })).default([]),
  /** La posición vino de la LCU (no es una estimación). */
  known: z.boolean().default(false),
});
export type InferredEnemyRole = z.infer<typeof InferredEnemyRole>;

export const LaneOpponentView = z.object({
  championId: z.number().int(),
  role: z.string(),
  confidence: z.number(),
  known: z.boolean().default(false),
});
export type LaneOpponentView = z.infer<typeof LaneOpponentView>;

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
  /** Roles estimados de los enemigos ya visibles (asignación óptima + probabilidad). */
  enemyRoles: z.array(InferredEnemyRole).default([]),
  /** Rivales de línea (en la línea inferior: ADC y soporte enemigos), con la confianza de cada uno. */
  laneOpponents: z.array(LaneOpponentView).default([]),
  bans: z.array(z.number().int()),
  /** Tiempo de la fase (`timer` de la sesión de la LCU): milisegundos que quedaban al leerla y total de la fase. `null` si la LCU no lo trae. */
  timer: z.object({ leftMs: z.number(), totalMs: z.number() }).nullable().default(null),
  /** Lado del mapa (`blue`/`red`) si se pudo leer del champ select. */
  mySide: z.enum(['blue', 'red']).nullable().default(null),
  /** Cola de la partida (`gameData.queue.id` del gameflow): 420 ranked solo, 450 ARAM, 1700 Arena… `null` si no se pudo leer. */
  queueId: z.number().int().nullable().default(null),
});
export type ChampSelectState = z.infer<typeof ChampSelectState>;
