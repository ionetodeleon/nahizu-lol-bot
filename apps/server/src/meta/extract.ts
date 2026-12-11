import {
  jungleRoute,
  routeKey,
  sideOf,
  computeThreatProfile,
  isFreeUpgrade,
  normalizeItemId,
  type Champion,
  type ItemIndex,
  type LivePlayer,
  type LiveSnapshot,
  type ThreatTag,
} from '@lolcoach/shared';
import type { Match, MatchParticipant, Timeline } from '../riot/endpoints';

const SLOT_LETTER: Record<number, string> = { 1: 'Q', 2: 'W', 3: 'E', 4: 'R' };

/** Clave de una página de runas completa: estilo principal + 4 runas (clave y 3 filas, en orden), estilo secundario + 2 runas (ordenadas) y 3 fragmentos. */
export function runePageKey(p: MatchParticipant): {
  key: string;
  keystone: number;
  shards: string;
} {
  const primary = p.perks.styles.find((s) => s.description === 'primaryStyle');
  const sub = p.perks.styles.find((s) => s.description === 'subStyle');
  const main = (primary?.selections ?? []).map((s) => s.perk);
  const second = (sub?.selections ?? []).map((s) => s.perk).sort((a, b) => a - b);
  const { offense, flex, defense } = p.perks.statPerks;
  const shards = `${offense},${flex},${defense}`;
  return {
    key: `${primary?.style ?? 0}:${main.join(',')}|${sub?.style ?? 0}:${second.join(',')}|${shards}`,
    keystone: main[0] ?? 0,
    shards,
  };
}

/** Hechizos ordenados (el orden D/F no importa para la meta). */
export const spellsKey = (p: MatchParticipant): string =>
  [p.summoner1Id, p.summoner2Id].sort((a, b) => a - b).join(',');

function finalSlots(p: MatchParticipant): number[] {
  return [p.item0, p.item1, p.item2, p.item3, p.item4, p.item5].filter((id) => id > 0);
}

/** Legendarios del inventario final (mejoras de Ornn normalizadas al ítem base; ítems de otros modos descartados). */
export function finalLegendaries(p: MatchParticipant, items: ItemIndex): number[] {
  const out = new Set<number>();
  for (const raw of finalSlots(p)) {
    const id = normalizeItemId(raw);
    if (items.get(id)?.kind === 'legendary') out.add(id);
  }
  return [...out].sort((a, b) => a - b);
}

/** Botas finales de nivel 2+ (las mejoras gratuitas de evento se llevan a sus botas base). 0 si no tiene. */
export function finalBoots(p: MatchParticipant, items: ItemIndex): number {
  for (const raw of finalSlots(p)) {
    let item = items.get(normalizeItemId(raw));
    if (item?.kind !== 'boots' || item.goldTotal < 900) continue;
    while (item && isFreeUpgrade(item, items)) item = items.get(item.from[0] ?? -1);
    if (item) return item.id;
  }
  return 0;
}

/** Cadena del ítem de apoyo: Mapamundi → Brújula Rúnica → Recompensa Mundial → Oposición Celestial / Tejesueños / Zaz'Zak / Trineo / Canción de Sangre. Todo cuenta como el ítem base que se compra al empezar. */
export const SUPPORT_QUEST_BASE = 3865;
const SUPPORT_QUEST_CHAIN: ReadonlySet<number> = new Set([
  3865, 3866, 3867, 3869, 3870, 3871, 3876, 3877,
]);
/** Crías de jungla: las variantes (1105–1107) cuentan como la cría base que se compra (1101–1103). */
const JUNGLE_PET_BASE: Readonly<Record<number, number>> = { 1105: 1103, 1106: 1102, 1107: 1101 };

/** Ítem base de un inicial: lleva la cadena de apoyo y las crías de jungla a lo que se compra al empezar. */
export function starterBase(id: number): number {
  if (SUPPORT_QUEST_CHAIN.has(id)) return SUPPORT_QUEST_BASE;
  return JUNGLE_PET_BASE[id] ?? id;
}

export interface TimelineSummary {
  /** Compras de los primeros 60 s (sin el amuleto), ordenadas. */
  startItems: string;
  /** Botas de nivel 2+ compradas (la última que quedó tras los deshacer); 0 si no compró. Respaldo cuando el inventario final no las muestra (p. ej. las vendió o se rellenó con otros ítems). */
  boots: number;
  /** Primeros 6 legendarios comprados, en orden: `a>b>c>d>e>f` (el core son los 3 primeros; el resto alimenta las ranuras 4–6). Vacío si no compró ninguno. */
  first3: string;
  /** Orden de maxeo: `Q>E>W` (por quién llega antes a nivel 5). */
  skillOrder: string;
  /** Primeros 3 niveles de habilidad: `QEW`. */
  skillStart: string;
  /** Primeros 18 niveles de habilidades normales (`QWEQQRQWQ…`). */
  skillSeq: string;
}

/** Resume el timeline de UN participante: ítems iniciales, orden de legendarios y orden de habilidades. */
export function summarizeTimeline(
  timeline: Timeline,
  participantId: number,
  items: ItemIndex,
): TimelineSummary {
  const events = timeline.info.frames
    .flatMap((f) => f.events)
    .filter((e) => e.participantId === participantId);
  events.sort((a, b) => a.timestamp - b.timestamp);

  // Compras con deshacer: ITEM_UNDO anula la última compra de ese ítem.
  const purchases: Array<{ id: number; ts: number }> = [];
  for (const e of events) {
    if (e.type === 'ITEM_PURCHASED' && e.itemId)
      purchases.push({ id: normalizeItemId(e.itemId), ts: e.timestamp });
    else if (e.type === 'ITEM_UNDO' && e.beforeId) {
      const undone = normalizeItemId(e.beforeId);
      for (let i = purchases.length - 1; i >= 0; i--) {
        if (purchases[i]!.id === undone) {
          purchases.splice(i, 1);
          break;
        }
      }
    }
  }

  // Iniciales: compras del primer minuto, llevadas a su ítem base (el de apoyo ya puede haber evolucionado, y a veces no deja compra visible:
  // si el jugador tocó cualquier ítem de la cadena en la partida, se cuenta el base).
  const start = purchases
    .filter((p) => p.ts <= 60_000 && items.get(p.id)?.kind !== 'trinket')
    .map((p) => starterBase(p.id));
  const touchedQuest = events.some(
    (e) => e.itemId !== undefined && e.type !== 'ITEM_UNDO' && SUPPORT_QUEST_CHAIN.has(e.itemId),
  );
  if (touchedQuest && !start.includes(SUPPORT_QUEST_BASE)) start.push(SUPPORT_QUEST_BASE);
  const startItems = start
    .filter((id, i) => id !== SUPPORT_QUEST_BASE || start.indexOf(id) === i)
    .sort((a, b) => a - b)
    .join(',');

  const legendaries: number[] = [];
  for (const p of purchases)
    if (items.get(p.id)?.kind === 'legendary' && !legendaries.includes(p.id))
      legendaries.push(p.id);

  let boots = 0;
  for (const p of purchases) {
    let item = items.get(p.id);
    if (item?.kind !== 'boots' || item.goldTotal < 900) continue;
    while (item && isFreeUpgrade(item, items)) item = items.get(item.from[0] ?? -1);
    if (item) boots = item.id;
  }

  // Habilidades: solo subidas normales de Q/W/E/R.
  const points: Record<number, number> = { 1: 0, 2: 0, 3: 0, 4: 0 };
  const reached5: Record<number, number> = {};
  const letters: string[] = [];
  for (const e of events) {
    if (
      e.type !== 'SKILL_LEVEL_UP' ||
      e.levelUpType !== 'NORMAL' ||
      !e.skillSlot ||
      !(e.skillSlot in points)
    )
      continue;
    points[e.skillSlot] = (points[e.skillSlot] ?? 0) + 1;
    letters.push(SLOT_LETTER[e.skillSlot] ?? '?');
    if (points[e.skillSlot] === 5 && reached5[e.skillSlot] === undefined)
      reached5[e.skillSlot] = e.timestamp;
  }
  const order = [1, 2, 3]
    .filter((slot) => (points[slot] ?? 0) > 0)
    .sort(
      (a, b) =>
        (reached5[a] ?? Infinity) - (reached5[b] ?? Infinity) ||
        (points[b] ?? 0) - (points[a] ?? 0) ||
        a - b,
    )
    .map((slot) => SLOT_LETTER[slot]);

  return {
    startItems,
    boots,
    first3: legendaries.slice(0, 6).join('>'),
    skillOrder: order.join('>'),
    skillStart: letters.slice(0, 3).join(''),
    skillSeq: letters.slice(0, 18).join(''),
  };
}

/** Rasgos de la composición que enfrenta el equipo `teamId` (la del equipo contrario), calculados con el mismo motor que usa la app en vivo (con el estado final de la partida). */
export function enemyTags(
  match: Match,
  teamId: number,
  champions: ReadonlyMap<number, Champion>,
  items: ItemIndex,
): ThreatTag[] {
  const mine = match.info.participants.filter((p) => p.teamId === teamId);
  const anchor = mine[0];
  if (!anchor) return [];
  const toPlayer = (p: MatchParticipant): LivePlayer => ({
    name: `p${p.participantId}`,
    championId: p.championId,
    championName: p.championName,
    team: p.teamId === 100 ? 'ORDER' : 'CHAOS',
    level: 18,
    position: p.teamPosition.toLowerCase(),
    kills: p.kills,
    deaths: p.deaths,
    assists: p.assists,
    creepScore: 0,
    isDead: false,
    items: finalSlots(p).map((id, slot) => ({ id, slot, count: 1 })),
    spells: ['', ''],
    isBot: false,
    isActive: p === anchor,
  });
  const snapshot: LiveSnapshot = {
    gameTime: match.info.gameDuration,
    gameMode: 'CLASSIC',
    mapNumber: 11,
    activePlayer: {
      name: `p${anchor.participantId}`,
      level: 18,
      currentGold: 0,
      runeIds: [],
      stats: {},
      abilityRanks: {},
    },
    players: match.info.participants.map(toPlayer),
    events: [],
  };
  return computeThreatProfile(snapshot, { champions, items }).tags;
}

export interface ParticipantRow {
  championId: number;
  role: string;
  win: boolean;
  runePage: string;
  keystone: number;
  shards: string;
  spells: string;
  boots: number;
  itemsFinal: number[];
  enemyTags: ThreatTag[];
  startItems: string | null;
  first3: string | null;
  skillOrder: string | null;
  skillStart: string | null;
  skillSeq?: string | null;
  /** Rival de línea (mismo rol en el otro equipo) y compañero de dúo; 0/ausente = no se sabe. */
  opponent?: number;
  partner?: number;
  /** Ruta de apertura del jungla (`blue:blue>gromp>wolves`) y minuto del primer gank/cangrejo (solo rol JUNGLE con timeline). */
  jgRoute?: string | null;
  jgFirst?: number | null;
  /** Aumentos elegidos (ARAM Caos y Arena), sin repetir. */
  augments?: number[];
}

/** Fila agregable de un participante. `timeline` puede faltar (entonces los campos del timeline quedan en `null`). */
export function participantRow(
  match: Match,
  p: MatchParticipant,
  ctx: {
    champions: ReadonlyMap<number, Champion>;
    items: ItemIndex;
    timeline?: Timeline | undefined;
    tagsByTeam: Map<number, ThreatTag[]>;
    /** Rol a guardar en lugar de la posición (modos sin líneas, como ARAM: `ALL`). */
    role?: string | undefined;
    /** Arena: ítems finales crudos (los de Arena no son los de la Grieta), dúo por subequipo y «ganar» = top 4. Sin composición enemiga. */
    arena?: boolean | undefined;
  },
): ParticipantRow {
  const runes = runePageKey(p);
  // Rasgos de la composición RIVAL de este participante (se calculan una vez por equipo).
  let tags = ctx.tagsByTeam.get(p.teamId);
  if (!tags && !ctx.arena) {
    tags = enemyTags(match, p.teamId, ctx.champions, ctx.items);
    ctx.tagsByTeam.set(p.teamId, tags);
  }
  const t = ctx.timeline ? summarizeTimeline(ctx.timeline, p.participantId, ctx.items) : undefined;
  const augments = augmentsOf(p);
  return {
    championId: p.championId,
    role: ctx.role ?? p.teamPosition,
    opponent: ctx.arena ? 0 : laneOpponent(match, p),
    partner: ctx.arena ? subteamPartner(match, p) : duoPartner(match, p),
    ...(ctx.arena ? {} : jungleOf(p, ctx.timeline)),
    ...(augments.length > 0 ? { augments } : {}),
    win: ctx.arena ? arenaWin(p) : p.win,
    runePage: runes.key,
    keystone: runes.keystone,
    shards: runes.shards,
    spells: spellsKey(p),
    boots: finalBoots(p, ctx.items) || (t?.boots ?? 0),
    itemsFinal: ctx.arena ? arenaItems(p) : finalLegendaries(p, ctx.items),
    enemyTags: ctx.arena ? [] : (tags ?? []),
    startItems: t?.startItems ?? null,
    first3: t?.first3 ?? null,
    skillOrder: t?.skillOrder ?? null,
    skillStart: t?.skillStart ?? null,
    skillSeq: t?.skillSeq ?? null,
  };
}

/** Aumentos elegidos (`playerAugment1..6`), sin ceros ni repetidos. */
export function augmentsOf(p: MatchParticipant): number[] {
  const ids = [
    p.playerAugment1,
    p.playerAugment2,
    p.playerAugment3,
    p.playerAugment4,
    p.playerAugment5,
    p.playerAugment6,
  ].filter((id): id is number => typeof id === 'number' && id > 0);
  return [...new Set(ids)];
}

/** Arena: se «gana» quedando entre los 4 primeros equipos (8 equipos de 2); sin puesto informado se usa el `win` de la API. */
export const arenaWin = (p: MatchParticipant): boolean =>
  typeof p.subteamPlacement === 'number' && p.subteamPlacement > 0
    ? p.subteamPlacement <= 4
    : p.win;

/** Ítems finales de Arena (casillas 0 a 5, sin el amuleto): se guardan crudos porque no son los de la Grieta. */
export function arenaItems(p: MatchParticipant): number[] {
  return [...new Set(finalSlots(p))].sort((a, b) => a - b);
}

/** Arena: el campeón del otro integrante del mismo subequipo (0 si no se sabe). */
export function subteamPartner(match: Match, p: MatchParticipant): number {
  if (!p.playerSubteamId) return 0;
  return (
    match.info.participants.find(
      (o) => o.participantId !== p.participantId && o.playerSubteamId === p.playerSubteamId,
    )?.championId ?? 0
  );
}

/** Rival de línea: el participante del otro equipo con la misma posición asignada (0 si no hay). */
export function laneOpponent(match: Match, p: MatchParticipant): number {
  if (!p.teamPosition) return 0;
  return (
    match.info.participants.find((o) => o.teamId !== p.teamId && o.teamPosition === p.teamPosition)
      ?.championId ?? 0
  );
}

const PARTNER: Record<string, string> = {
  BOTTOM: 'UTILITY',
  UTILITY: 'BOTTOM',
  JUNGLE: 'MIDDLE',
  MIDDLE: 'JUNGLE',
};
/** Compañero de dúo: ADC↔soporte y jungla↔mid (0 si no aplica). */
export function duoPartner(match: Match, p: MatchParticipant): number {
  const want = PARTNER[p.teamPosition];
  if (!want) return 0;
  return (
    match.info.participants.find((o) => o.teamId === p.teamId && o.teamPosition === want)
      ?.championId ?? 0
  );
}

/** Ruta de apertura de un jungla desde el timeline (vacío si no es jungla o no hay timeline). */
function jungleOf(p: MatchParticipant, timeline: Timeline | undefined) {
  if (p.teamPosition !== 'JUNGLE' || !timeline) return {};
  const frames = timeline.info.frames.map((f) => ({
    timestamp: f.timestamp ?? 0,
    ...(f.participantFrames ? { participantFrames: f.participantFrames } : {}),
    events: f.events,
  }));
  const side = sideOf(p.teamId);
  const r = jungleRoute(frames, p.participantId, side);
  return r ? { jgRoute: routeKey(side, r.route), jgFirst: r.firstMin } : {};
}
