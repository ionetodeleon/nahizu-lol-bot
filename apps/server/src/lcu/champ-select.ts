import {
  distributionFromCounts,
  fallbackRoleDistribution,
  inferRoles,
  laneOpponents,
  ROLES,
  type Champion,
  type ChampSelectPlayer,
  type ChampSelectState,
  type Role,
  type RoleSlot,
} from '@lolcoach/shared';
import { z } from 'zod';

const RawPlayer = z.object({
  cellId: z.number().int(),
  championId: z.number().int().default(0),
  championPickIntent: z.number().int().default(0),
  assignedPosition: z.string().default(''),
  /** 1 = equipo azul, 2 = equipo rojo (de la LCU). */
  team: z.number().int().optional(),
});
const RawAction = z.object({
  actorCellId: z.number().int(),
  championId: z.number().int().default(0),
  completed: z.boolean().default(false),
  type: z.string(),
});
const RawSession = z.object({
  localPlayerCellId: z.number().int(),
  myTeam: z.array(RawPlayer).default([]),
  theirTeam: z.array(RawPlayer).default([]),
  actions: z.array(z.array(RawAction)).default([]),
  bans: z
    .object({
      myTeamBans: z.array(z.number().int()).default([]),
      theirTeamBans: z.array(z.number().int()).default([]),
    })
    .partial()
    .default({}),
  timer: z
    .object({
      phase: z.string().default(''),
      adjustedTimeLeftInPhase: z.number(),
      totalTimeInPhase: z.number(),
    })
    .partial()
    .default({}),
});

/**
 * Normaliza `/lol-champ-select/v1/session`. No expone nombres de invocador: en ranked están
 * ocultos y no se intenta des-anonimizarlos.
 */
export function parseChampSelectSession(raw: unknown): ChampSelectState | undefined {
  const parsed = RawSession.safeParse(raw);
  if (!parsed.success) return undefined;
  const s = parsed.data;
  const pickActions = s.actions.flat().filter((a) => a.type === 'pick');

  const toPlayer = (p: z.infer<typeof RawPlayer>): ChampSelectPlayer => {
    const mine = pickActions.filter((a) => a.actorCellId === p.cellId);
    // Sin acciones de pick (ARAM, etc.): si ya tiene campeón, está asignado/bloqueado.
    const locked = mine.length > 0 ? mine.some((a) => a.completed) : p.championId > 0;
    return {
      cellId: p.cellId,
      championId: p.championId,
      championPickIntent: p.championPickIntent,
      position: p.assignedPosition.toLowerCase(),
      isLocalPlayer: p.cellId === s.localPlayerCellId,
      locked,
    };
  };

  const myTeam = s.myTeam.map(toPlayer);
  const theirTeam = s.theirTeam.map(toPlayer);
  const me = myTeam.find((p) => p.isLocalPlayer);
  const myChampionId = me ? (me.championId > 0 ? me.championId : me.championPickIntent) : 0;
  const myPosition = me?.position ?? '';
  const opponent = myPosition
    ? theirTeam.find((p) => p.position === myPosition && p.championId > 0)
    : undefined;

  return {
    phase: s.timer.phase ?? '',
    localCellId: s.localPlayerCellId,
    myTeam,
    theirTeam,
    myChampionId,
    myChampionLocked: me?.locked ?? false,
    myPosition,
    laneOpponentChampionId: opponent?.championId ?? null,
    enemyRoles: [],
    laneOpponents: [],
    bans: [...(s.bans.myTeamBans ?? []), ...(s.bans.theirTeamBans ?? [])].filter((id) => id > 0),
    timer:
      s.timer.adjustedTimeLeftInPhase !== undefined && s.timer.totalTimeInPhase
        ? {
            leftMs: Math.max(0, s.timer.adjustedTimeLeftInPhase),
            totalMs: s.timer.totalTimeInPhase,
          }
        : null,
    mySide: s.myTeam.some((p) => p.team === 1)
      ? 'blue'
      : s.myTeam.some((p) => p.team === 2)
        ? 'red'
        : null,
    queueId: null,
  };
}

export interface RoleSources {
  championOf(id: number): Champion | undefined;
  /** Partidas por rol de la meta (en mayúsculas de Riot) si hay datos de ese campeón; `undefined` si no. */
  roleCounts?(championId: number): Record<string, number> | undefined;
}

/**
 * Agrega a la sesión los roles estimados de los enemigos y el rival de línea. Se recalcula en cada actualización
 * (al bloquear un pick aparece un enemigo nuevo y las probabilidades se reparten de nuevo). Solo usa lo que la LCU ya muestra:
 * no se des-anonimiza a nadie.
 */
export function withInferredRoles(state: ChampSelectState, src: RoleSources): ChampSelectState {
  const slots: RoleSlot[] = state.theirTeam
    .filter((p) => p.championId > 0)
    .map((p) => ({
      key: p.cellId,
      championId: p.championId,
      assigned: ROLES.includes(p.position as Role) ? (p.position as Role) : undefined,
    }));
  const distribution = (id: number) => {
    const counts = src.roleCounts?.(id);
    const fromMeta = counts ? distributionFromCounts(counts) : {};
    return Object.keys(fromMeta).length > 0
      ? fromMeta
      : fallbackRoleDistribution(src.championOf(id));
  };
  const inferred = inferRoles(slots, distribution);
  const lane = laneOpponents(state.myPosition, inferred);
  return {
    ...state,
    enemyRoles: inferred.map((e) => ({
      cellId: e.key,
      championId: e.championId,
      role: e.role,
      confidence: e.confidence,
      alternatives: e.alternatives,
      known: e.known,
    })),
    laneOpponents: lane,
    laneOpponentChampionId: lane[0]?.championId ?? state.laneOpponentChampionId,
  };
}
