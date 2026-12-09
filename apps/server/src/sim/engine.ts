import type { Champion, ChampSelectState, Item, LivePlayer, LiveSnapshot } from '@lolcoach/shared';
import type { ChampSelectStep, Frame, PlayerPatch, Position, SimScenario } from './scenario';

/** Estado mutable de la partida simulada (lo que hacen los cuadros y los botones de eventos). */
export interface PState {
  level: number;
  kills: number;
  deaths: number;
  assists: number;
  cs: number;
  items: number[];
  dead: boolean;
}
export interface GState {
  t: number;
  gold: number;
  me: PState;
  allies: PState[];
  enemies: PState[];
}

const blank = (): PState => ({
  level: 1,
  kills: 0,
  deaths: 0,
  assists: 0,
  cs: 0,
  items: [],
  dead: false,
});

export function initialState(sc: SimScenario): GState {
  return {
    t: 0,
    gold: 500,
    me: blank(),
    allies: sc.allies.map(blank),
    enemies: sc.enemies.map(blank),
  };
}

const patch = (p: PState, d: PlayerPatch | null | undefined): PState =>
  d ? { ...p, ...Object.fromEntries(Object.entries(d).filter(([, v]) => v !== undefined)) } : p;

/** Aplica un cuadro: lo que trae pisa lo anterior, lo demás se mantiene. */
export function applyFrame(s: GState, f: Frame): GState {
  return {
    t: f.t,
    gold: f.gold ?? s.gold,
    me: patch(s.me, f.me),
    allies: s.allies.map((a, i) => patch(a, f.allies?.[i])),
    enemies: s.enemies.map((e, i) => patch(e, f.enemies?.[i])),
  };
}

/** Estado en el segundo `t`: todos los cuadros hasta ahí, en orden. */
export function stateAt(sc: SimScenario, t: number): GState {
  let s = initialState(sc);
  for (const f of sc.game?.frames ?? []) {
    if (f.t > t) break;
    s = applyFrame(s, f);
  }
  return { ...s, t };
}

/** Índice del último cuadro con `t` ≤ al pedido (−1 si todavía no hay). */
export function frameIndexAt(sc: SimScenario, t: number): number {
  let idx = -1;
  (sc.game?.frames ?? []).forEach((f, i) => {
    if (f.t <= t) idx = i;
  });
  return idx;
}

export type SimAction =
  | { kind: 'enemyBuys'; index: number; itemId: number }
  | { kind: 'enemySells'; index: number; itemId: number }
  | { kind: 'enemyKills'; index: number }
  | { kind: 'enemyDies'; index: number }
  | { kind: 'enemyLevel'; index: number }
  | { kind: 'meBuys'; itemId: number }
  | { kind: 'meSells'; itemId: number }
  | { kind: 'meKills' }
  | { kind: 'meDies' }
  | { kind: 'meLevel' }
  | { kind: 'gold'; delta: number };

const MAX_SLOTS = 6;

/**
 * Efecto de un botón de eventos. Comprar usa las recetas: se consumen los componentes que ya tenías y se cobra lo que falta
 * (si no alcanza el oro, igual se compra: es un simulador, no una tienda). Vender devuelve el 70 %.
 */
export function applyAction(s: GState, a: SimAction, items: ReadonlyMap<number, Item>): GState {
  const next: GState = {
    ...s,
    me: { ...s.me, items: [...s.me.items] },
    allies: s.allies,
    enemies: s.enemies.map((e) => ({ ...e, items: [...e.items] })),
  };
  const enemy = (i: number) => next.enemies[i];
  switch (a.kind) {
    case 'enemyBuys': {
      const e = enemy(a.index);
      if (e && e.items.length < MAX_SLOTS) e.items.push(a.itemId);
      return next;
    }
    case 'enemySells': {
      const e = enemy(a.index);
      const at = e?.items.indexOf(a.itemId) ?? -1;
      if (e && at >= 0) e.items.splice(at, 1);
      return next;
    }
    case 'enemyKills': {
      const e = enemy(a.index);
      if (e) {
        e.kills++;
        e.level = Math.min(18, e.level + 1);
      }
      return next;
    }
    case 'enemyDies': {
      const e = enemy(a.index);
      if (e) e.deaths++;
      return next;
    }
    case 'enemyLevel': {
      const e = enemy(a.index);
      if (e) e.level = Math.min(18, e.level + 1);
      return next;
    }
    case 'meBuys': {
      const item = items.get(a.itemId);
      const inv = next.me.items;
      let cost = item?.goldTotal ?? 0;
      for (const part of item?.from ?? []) {
        const at = inv.indexOf(part);
        if (at >= 0) {
          inv.splice(at, 1);
          cost -= items.get(part)?.goldTotal ?? 0;
        }
      }
      if (inv.length < MAX_SLOTS) {
        inv.push(a.itemId);
        next.gold = Math.max(0, next.gold - Math.max(0, cost));
      }
      return next;
    }
    case 'meSells': {
      const at = next.me.items.indexOf(a.itemId);
      if (at >= 0) {
        next.me.items.splice(at, 1);
        next.gold += Math.floor((items.get(a.itemId)?.goldTotal ?? 0) * 0.7);
      }
      return next;
    }
    case 'meKills':
      next.me.kills++;
      next.gold += 300;
      return next;
    case 'meDies':
      next.me.deaths++;
      return next;
    case 'meLevel':
      next.me.level = Math.min(18, next.me.level + 1);
      return next;
    case 'gold':
      next.gold = Math.max(0, next.gold + a.delta);
      return next;
  }
}

export type ChampionLookup = (nameOrId: string) => Champion | undefined;

/** Resolver por id de Data Dragon o por nombre (sin distinguir mayúsculas ni espacios). */
export function championLookup(champions: readonly Champion[]): ChampionLookup {
  const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
  const map = new Map<string, Champion>();
  for (const c of champions) {
    map.set(norm(c.id), c);
    map.set(norm(c.name), c);
  }
  return (q) => map.get(norm(q));
}

const POSITIONS: Position[] = ['top', 'jungle', 'middle', 'bottom', 'utility'];

/** Posiciones de los aliados: las que dice el escenario y, si faltan, las que quedan libres. */
function allyPositions(sc: SimScenario): Position[] {
  const used = new Set<Position>(
    [sc.me.position, ...sc.allies.map((a) => a.position)].filter((p): p is Position => !!p),
  );
  const free = POSITIONS.filter((p) => !used.has(p));
  return sc.allies.map((a) => a.position ?? free.shift() ?? 'middle');
}

const player = (
  c: Champion | undefined,
  fallback: string,
  team: 'ORDER' | 'CHAOS',
  position: string,
  st: PState,
  spells: [string, string],
  isActive: boolean,
  index: number,
): LivePlayer => ({
  name: `${c?.name ?? fallback}#${team === 'ORDER' ? 'A' : 'E'}${index}`,
  championId: c?.key ?? null,
  championName: c?.name ?? fallback,
  team,
  level: st.level,
  position,
  kills: st.kills,
  deaths: st.deaths,
  assists: st.assists,
  creepScore: st.cs,
  isDead: st.dead,
  items: st.items.map((id, slot) => ({ id, slot, count: 1 })),
  spells,
  isBot: false,
  isActive,
});

/** El `LiveSnapshot` que vería la app (el mismo formato que sale del parser de la Live Client API). */
export function toSnapshot(sc: SimScenario, s: GState, find: ChampionLookup): LiveSnapshot {
  const mePos = sc.me.position ?? 'middle';
  const spells: [string, string] = sc.me.spells ?? ['SummonerFlash', 'SummonerHeal'];
  const players: LivePlayer[] = [
    player(find(sc.me.champion), sc.me.champion, 'ORDER', mePos, s.me, spells, true, 0),
  ];
  const aPos = allyPositions(sc);
  sc.allies.forEach((u, i) =>
    players.push(
      player(
        find(u.champion),
        u.champion,
        'ORDER',
        aPos[i] ?? '',
        s.allies[i] ?? blank(),
        ['SummonerFlash', 'SummonerHeal'],
        false,
        i + 1,
      ),
    ),
  );
  sc.enemies.forEach((u, i) =>
    players.push(
      player(
        find(u.champion),
        u.champion,
        'CHAOS',
        u.position ?? '',
        s.enemies[i] ?? blank(),
        ['SummonerFlash', 'SummonerIgnite'],
        false,
        i,
      ),
    ),
  );
  const me = players[0]!;
  return {
    gameTime: s.t,
    gameMode: sc.game?.mode ?? 'CLASSIC',
    mapNumber: sc.game?.mode === 'KIWI' ? 12 : sc.game?.mode === 'CHERRY' ? 30 : 11,
    activePlayer: {
      name: me.name,
      level: s.me.level,
      currentGold: s.gold,
      runeIds: [],
      stats: {},
      abilityRanks: simRanks(s.me.level),
    },
    players,
    ...(sc.game?.augments ? { augments: sc.game.augments } : {}),
    events: (sc.game?.events ?? [])
      .filter((e) => e.t <= s.t)
      .map((e, i) => ({ id: i, name: e.name, time: e.t, data: e.data })),
  };
}

/** Champ select tal como lo entrega la LCU ya parseado (los enemigos no llevan posición: en ranked no se conoce). */
export function toChampSelect(
  sc: SimScenario,
  step: ChampSelectStep,
  find: ChampionLookup,
): ChampSelectState {
  const id = (name: string | undefined) => (name ? (find(name)?.key ?? 0) : 0);
  const mePos = sc.me.position ?? 'middle';
  const aPos = allyPositions(sc);
  const meId = id(step.me ?? sc.me.champion);
  const locked = step.locked ?? false;
  const myTeam = [
    {
      cellId: 0,
      championId: locked ? meId : 0,
      championPickIntent: meId,
      position: mePos,
      isLocalPlayer: true,
      locked,
    },
    ...sc.allies.map((_, i) => {
      const cid = id(step.allies?.[i]);
      return {
        cellId: i + 1,
        championId: cid,
        championPickIntent: cid,
        position: aPos[i] ?? '',
        isLocalPlayer: false,
        locked: cid > 0,
      };
    }),
  ];
  const theirTeam = sc.enemies.map((_, i) => {
    const cid = id(step.enemies?.[i]);
    return {
      cellId: 5 + i,
      championId: cid,
      championPickIntent: 0,
      position: '',
      isLocalPlayer: false,
      locked: cid > 0,
    };
  });
  return {
    phase: step.phase ?? (locked ? 'FINALIZATION' : 'BAN_PICK'),
    localCellId: 0,
    myTeam,
    theirTeam,
    myChampionId: meId,
    myChampionLocked: locked,
    myPosition: mePos,
    laneOpponentChampionId: null,
    enemyRoles: [],
    laneOpponents: [],
    bans: (step.bans ?? []).map((b) => id(b)).filter((x) => x > 0),
    timer: { leftMs: locked ? 18000 : 24000, totalMs: 30000 },
    mySide: null,
    queueId: null,
  };
}

/** Rangos de habilidad del simulador: sigue Q > E > W y deja SIEMPRE un punto sin gastar (para ver el aviso de "subí la X"). */
export function simRanks(level: number): Record<string, number> {
  const r: Record<string, number> = { Q: 0, W: 0, E: 0, R: 0 };
  let spend = Math.max(0, level - 1);
  for (const k of ['R', 'Q', 'E', 'W', 'Q', 'E', 'W'] as const) {
    const cap =
      k === 'R'
        ? level >= 16
          ? 3
          : level >= 11
            ? 2
            : level >= 6
              ? 1
              : 0
        : Math.min(5, Math.ceil(level / 2));
    while (spend > 0 && r[k]! < cap) {
      r[k]!++;
      spend--;
    }
  }
  return r;
}
