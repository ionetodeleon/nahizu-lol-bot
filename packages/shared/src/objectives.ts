import raw from './objective-timers.json';
import type { GameEvent, LiveSnapshot } from './game';

/** Tiempos de los objetivos (editables en `objective-timers.json`, no están en la lógica). */
export type ObjectiveTable = typeof raw;
export const OBJECTIVE_TIMERS: ObjectiveTable = raw;

export type Side = 'ally' | 'enemy';
export type ObjectiveId = 'dragon' | 'grubs' | 'herald' | 'baron';

export interface ObjectiveRow {
  id: ObjectiveId;
  label: string;
  /** `up` = ya apareció; `respawning` = vuelve en `secondsLeft`; `gone` = ya no vuelve (heraldo después del límite). */
  state: 'up' | 'respawning' | 'gone';
  /** Segundo de partida en el que aparece (si es futuro). */
  at: number | null;
  secondsLeft: number | null;
  /** Tipo de dragón que mató el último equipo, si se conoce ("Infernal"). */
  detail?: string;
}
export interface InhibRow {
  /** Id tal cual lo manda la Live API (`Barracks_T1_L1`). */
  id: string;
  side: Side;
  respawnAt: number;
  secondsLeft: number;
}
export interface ObjectiveBoard {
  rows: ObjectiveRow[];
  /** Dragones matados por cada equipo y, si ya hay, quién tiene el alma. */
  dragons: { ally: number; enemy: number; soul: Side | null; types: string[] };
  inhibs: InhibRow[];
}

export const DRAGON_NAME: Record<string, string> = {
  Fire: 'Infernal',
  Water: 'Océano',
  Earth: 'Montaña',
  Air: 'Nube',
  Hextech: 'Hextech',
  Chemtech: 'Quimiotécnico',
  Elder: 'Ancestral',
};

/** Evento de la Live API cuando matan una Larva del Vacío (`HordeKill`); se acepta también `VoidGrubKill` por si cambia. */
const GRUB_EVENTS = /^(HordeKill|VoidGrubKill)$/;

const strip = (n: string) => n.split('#')[0]!.trim().toLowerCase();

/** Equipo del jugador que hizo el evento (`KillerName`), o `null` si no se puede saber (súbdito, torre…). */
function sideOf(e: GameEvent, snapshot: LiveSnapshot, myTeam: string | undefined): Side | null {
  const killer = typeof e.data.KillerName === 'string' ? strip(e.data.KillerName) : '';
  if (!killer || !myTeam) return null;
  const p = snapshot.players.find((x) => strip(x.name) === killer);
  return p ? (p.team === myTeam ? 'ally' : 'enemy') : null;
}

/** Equipo dueño de un inhibidor por su id (`Barracks_T1_L1`: T1 = azul/ORDER, T2 = rojo/CHAOS). */
function inhibSide(id: string, myTeam: string | undefined): Side | null {
  const m = /_T([12])_/.exec(id);
  if (!m || !myTeam) return null;
  const owner = m[1] === '1' ? 'ORDER' : 'CHAOS';
  return owner === myTeam ? 'ally' : 'enemy';
}

/**
 * Estado de los objetivos a partir de los eventos reales de la Live API (`DragonKill`, `HeraldKill`, `BaronKill`, `InhibKilled`, `InhibRespawned`).
 * Solo informa lo que ya pasó y los tiempos de la tabla: no deduce nada que no se vea en la partida.
 */
export function objectiveBoard(
  snapshot: LiveSnapshot,
  table: ObjectiveTable = OBJECTIVE_TIMERS,
): ObjectiveBoard {
  const now = snapshot.gameTime;
  const myTeam = snapshot.players.find((p) => p.isActive)?.team;
  const ev = (name: string) => snapshot.events.filter((e) => e.name === name);
  const lastTime = (list: GameEvent[]) =>
    list.length ? Math.max(...list.map((e) => e.time)) : null;

  const row = (
    id: ObjectiveId,
    label: string,
    first: number,
    respawn: number,
    killed: GameEvent[],
    despawn?: number,
    detail?: string,
  ): ObjectiveRow => {
    const last = lastTime(killed);
    const at = last === null ? first : last + respawn;
    if (despawn !== undefined && at >= despawn)
      return { id, label, state: 'gone', at: null, secondsLeft: null };
    const base = { id, label, ...(detail ? { detail } : {}) };
    if (despawn !== undefined && now >= despawn && now >= at)
      return { id, label, state: 'gone', at: null, secondsLeft: null };
    return now >= at
      ? { ...base, state: 'up', at: null, secondsLeft: null }
      : { ...base, state: 'respawning', at, secondsLeft: Math.ceil(at - now) };
  };

  const dragonKills = ev('DragonKill');
  let soulTime: number | null = null;
  const dragons = { ally: 0, enemy: 0, soul: null as Side | null, types: [] as string[] };
  for (const e of dragonKills) {
    const type = typeof e.data.DragonType === 'string' ? e.data.DragonType : '';
    if (type && type !== 'Elder') dragons.types.push(DRAGON_NAME[type] ?? type);
    const side = sideOf(e, snapshot, myTeam);
    if (side && type !== 'Elder') {
      dragons[side]++;
      if (dragons[side] === table.dragon.soulAt && !dragons.soul) {
        dragons.soul = side;
        soulTime = e.time;
      }
    }
  }
  const lastDragon = dragonKills.at(-1);
  const lastType =
    typeof lastDragon?.data.DragonType === 'string' ? lastDragon.data.DragonType : '';

  // Con el alma ya tomada, el próximo dragón es el Ancestral: `elderDelay` después del último elemental (notas 14.3).
  const dragonRow =
    soulTime !== null
      ? row(
          'dragon',
          'Dragón Ancestral',
          soulTime + table.dragon.elderDelay,
          table.dragon.elderDelay,
          dragonKills.filter((e) => e.data.DragonType === 'Elder'),
          undefined,
          undefined,
        )
      : row(
          'dragon',
          'Dragón',
          table.dragon.first,
          table.dragon.respawn,
          dragonKills,
          undefined,
          lastType ? (DRAGON_NAME[lastType] ?? lastType) : undefined,
        );

  // Larvas del Vacío: una sola tanda (no reaparecen desde 25.09). Se van al matar las 3 o al llegar el Heraldo.
  const grubKills = snapshot.events.filter((e) => GRUB_EVENTS.test(e.name)).length;
  const grubsRow: ObjectiveRow =
    grubKills >= table.grubs.count || now >= table.grubs.despawn
      ? { id: 'grubs', label: 'Larvas del Vacío', state: 'gone', at: null, secondsLeft: null }
      : now >= table.grubs.first
        ? { id: 'grubs', label: 'Larvas del Vacío', state: 'up', at: null, secondsLeft: null }
        : {
            id: 'grubs',
            label: 'Larvas del Vacío',
            state: 'respawning',
            at: table.grubs.first,
            secondsLeft: Math.ceil(table.grubs.first - now),
          };

  const rows: ObjectiveRow[] = [
    dragonRow,
    grubsRow,
    row(
      'herald',
      'Heraldo de la Grieta',
      table.herald.first,
      table.herald.respawn,
      ev('HeraldKill'),
      table.herald.despawn,
    ),
    row('baron', 'Barón', table.baron.first, table.baron.respawn, ev('BaronKill')),
  ];

  // Inhibidores: caído (`InhibKilled`) hasta su `InhibRespawned` o, si ese evento no llegó, hasta `time + respawn`.
  const inhibs: InhibRow[] = [];
  for (const e of ev('InhibKilled')) {
    const id = typeof e.data.InhibKilled === 'string' ? e.data.InhibKilled : '';
    const side = inhibSide(id, myTeam);
    if (!id || !side) continue;
    const back = snapshot.events.some(
      (x) => x.name === 'InhibRespawned' && x.data.InhibRespawned === id && x.time > e.time,
    );
    const respawnAt = e.time + table.inhibitor.respawn;
    if (back || now >= respawnAt) continue;
    inhibs.push({ id, side, respawnAt, secondsLeft: Math.ceil(respawnAt - now) });
  }
  return { rows, dragons, inhibs };
}

export interface ObjectiveWarning {
  key: string;
  text: string;
}

/** Avisos "en 60 s / 30 s": solo los umbrales que se cruzaron entre `prev` y `now` (sin repetir, sin spam si el tiempo salta). */
export function objectiveWarnings(
  board: ObjectiveBoard,
  prev: number,
  now: number,
  table: ObjectiveTable = OBJECTIVE_TIMERS,
): ObjectiveWarning[] {
  const out: ObjectiveWarning[] = [];
  const check = (key: string, label: string, at: number | null) => {
    if (at === null) return;
    for (const s of table.warnAt)
      if (prev < at - s && now >= at - s && now < at)
        out.push({ key: `${key}:${at}:${s}`, text: `${label} en ${s} s` });
  };
  for (const r of board.rows) check(r.id, r.label, r.at);
  for (const i of board.inhibs)
    check(
      i.id,
      i.side === 'ally' ? 'Tu inhibidor vuelve' : 'Inhibidor enemigo vuelve',
      i.respawnAt,
    );
  return out.slice(0, 2); // nunca más de dos a la vez
}

/** `1:05` para un tiempo restante. */
export const clock = (s: number): string =>
  `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
