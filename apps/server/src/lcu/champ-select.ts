import type { ChampSelectPlayer, ChampSelectState } from '@lolcoach/shared';
import { z } from 'zod';

const RawPlayer = z.object({
  cellId: z.number().int(),
  championId: z.number().int().default(0),
  championPickIntent: z.number().int().default(0),
  assignedPosition: z.string().default(''),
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
    .object({ phase: z.string().default('') })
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
    bans: [...(s.bans.myTeamBans ?? []), ...(s.bans.theirTeamBans ?? [])].filter((id) => id > 0),
  };
}
