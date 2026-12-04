import { normalizeItemId } from './items';
import type { LivePlayer, LiveSnapshot } from './game';
import { peaksOf } from './matchup';
import { count } from './plural';

/** Lo que el modelo de poder necesita de un ítem (de Data Dragon). */
export interface ItemInfo {
  kind: string;
  goldTotal: number;
}
export type ItemLookup = (id: number) => ItemInfo | undefined;

/** Ítems completos (legendarios) y botas: lo que ya se compró de verdad. */
const isBuilt = (i: ItemInfo | undefined): i is ItemInfo =>
  !!i && (i.kind === 'legendary' || i.kind === 'boots');

export interface PowerView {
  name: string;
  championName: string;
  side: 'ally' | 'enemy';
  level: number;
  /** Legendarios completos (sin contar botas). */
  completed: number;
  /** Oro en ítems completos y botas. */
  itemGold: number;
  kills: number;
  deaths: number;
  position: string;
}

export function viewOf(p: LivePlayer, myTeam: string, items: ItemLookup): PowerView {
  let completed = 0;
  let itemGold = 0;
  for (const it of p.items) {
    const info = items(normalizeItemId(it.id));
    if (!isBuilt(info)) continue;
    itemGold += info.goldTotal * Math.max(1, it.count);
    if (info.kind === 'legendary') completed += Math.max(1, it.count);
  }
  return {
    name: p.name,
    championName: p.championName,
    side: p.team === myTeam ? 'ally' : 'enemy',
    level: p.level,
    completed,
    itemGold,
    kills: p.kills,
    deaths: p.deaths,
    position: p.position,
  };
}

/**
 * Poder de un jugador en «niveles equivalentes» (simple y explicable): su nivel (con saltos en 6, 11 y 16: la definitiva), el oro en ítems
 * completos (3.000 de oro ≈ 2 niveles) y su saldo de asesinatos/muertes (visible en el marcador; ±1,5 como mucho).
 */
export function powerOf(v: Pick<PowerView, 'level' | 'itemGold' | 'kills' | 'deaths'>): number {
  const ult = (v.level >= 6 ? 1.5 : 0) + (v.level >= 11 ? 1 : 0) + (v.level >= 16 ? 1 : 0);
  const kd = Math.max(-1.5, Math.min(1.5, (v.kills - v.deaths) * 0.2));
  return v.level + ult + v.itemGold / 1500 + kd;
}

export type WindowState = 'trade' | 'even' | 'safe';
export const WINDOW_LABEL: Record<WindowState, string> = {
  trade: 'Tradeá',
  even: 'Parejo',
  safe: 'Jugá seguro',
};
/** Umbrales con histéresis: se entra a «tradeá» / «jugá seguro» con ±2 niveles de poder y se sale recién al volver a ±1. */
export const WINDOW_THRESHOLDS = { enter: 2, exit: 1 } as const;

export interface PeakInfo {
  champion: string;
  text: string;
  /** Minuto estimado (solo para los ítems; null si no se puede estimar). */
  etaMin: number | null;
}
export interface PowerWindow {
  state: WindowState;
  /** Mi poder menos el del rival (en niveles equivalentes). */
  diff: number;
  reason: string;
  opponent: string;
  mine: PeakInfo | null;
  theirs: PeakInfo | null;
  /** Niveles de hoy (el pico es el PRÓXIMO: «nivel 16» no es el nivel actual). */
  myLevel: number;
  oppLevel: number;
}

const ordinal = (n: number) =>
  ['', 'primer', 'segundo', 'tercer', 'cuarto', 'quinto', 'sexto'][n] ?? `${n}.º`;

/** Próximo pico de un jugador: el nivel o la cantidad de ítems completos que viene (según la tabla editable de picos). */
export function nextPeak(v: PowerView, goldNow: number | null, t: number): PeakInfo | null {
  const peaks = peaksOf(v.championName);
  const level = peaks.levels.filter((l) => l > v.level).sort((a, b) => a - b)[0];
  const item = peaks.items.filter((n) => n > v.completed).sort((a, b) => a - b)[0];
  if (item === undefined && level === undefined) return null;
  // El ítem se estima con el ritmo de oro de la partida: (oro en ítems + oro en mano) por minuto.
  let eta: number | null = null;
  if (item !== undefined && t >= 300) {
    const perMin = (v.itemGold + (goldNow ?? 0)) / (t / 60);
    const missing = Math.max(0, item * 3000 - v.itemGold - (goldNow ?? 0));
    if (perMin > 0) eta = Math.round(t / 60 + missing / perMin);
  }
  // Se muestra el más cercano: el ítem si su estimación llega antes que el nivel, y el nivel si no hay estimación.
  if (item !== undefined && (level === undefined || (eta !== null && eta <= t / 60 + 6)))
    return { champion: v.championName, text: `${ordinal(item)} ítem`, etaMin: eta };
  return level !== undefined
    ? { champion: v.championName, text: `nivel ${level}`, etaMin: null }
    : { champion: v.championName, text: `${ordinal(item!)} ítem`, etaMin: eta };
}

/**
 * Ventana de poder contra el rival de línea. `prev` es el estado anterior (para la histéresis: sin eso la tarjeta oscilaría con cada compra).
 * Solo usa lo visible en la partida (niveles, ítems y marcador): nada del oro exacto del rival.
 */
export function powerWindow(
  me: PowerView,
  opp: PowerView,
  goldNow: number,
  t: number,
  prev: WindowState | null,
): PowerWindow {
  const diff = Math.round((powerOf(me) - powerOf(opp)) * 10) / 10;
  const { enter, exit } = WINDOW_THRESHOLDS;
  let state: WindowState;
  if (prev === 'trade') state = diff >= exit ? 'trade' : diff <= -enter ? 'safe' : 'even';
  else if (prev === 'safe') state = diff <= -exit ? 'safe' : diff >= enter ? 'trade' : 'even';
  else state = diff >= enter ? 'trade' : diff <= -enter ? 'safe' : 'even';

  // Motivo: el factor visible que más pesa en la diferencia.
  const parts = [
    {
      w: me.level - opp.level,
      text: (d: number) =>
        d > 0
          ? `vas ${d} ${d === 1 ? 'nivel' : 'niveles'} arriba`
          : `${opp.championName} va ${-d} ${d === -1 ? 'nivel' : 'niveles'} arriba`,
    },
    {
      w: me.completed - opp.completed,
      text: (d: number) =>
        d > 0
          ? `tenés ${d} ${d === 1 ? 'ítem completo' : 'ítems completos'} más`
          : `${opp.championName} tiene ${-d} ${d === -1 ? 'ítem completo' : 'ítems completos'} más`,
    },
    {
      w: me.kills - me.deaths - (opp.kills - opp.deaths),
      text: (d: number) =>
        d > 0
          ? `llevás ${d} de ventaja en el marcador`
          : `${opp.championName} lleva ${-d} de ventaja en el marcador`,
    },
  ];
  const top = parts.filter((p) => p.w !== 0).sort((a, b) => Math.abs(b.w) - Math.abs(a.w))[0];
  const reason = top
    ? `${top.text(top.w)[0]!.toUpperCase()}${top.text(top.w).slice(1)}.`
    : `Vos y ${opp.championName} están parejos en nivel, ítems y marcador.`;
  return {
    state,
    diff,
    reason,
    opponent: opp.championName,
    mine: nextPeak(me, goldNow, t),
    theirs: nextPeak(opp, null, t),
    myLevel: me.level,
    oppLevel: opp.level,
  };
}

/** Rival de línea: el jugador del otro equipo en mi misma posición (la que informa la Live API). */
export function laneOpponentOf(snapshot: LiveSnapshot, me: LivePlayer): LivePlayer | null {
  if (!me.position) return null;
  return snapshot.players.find((p) => p.team !== me.team && p.position === me.position) ?? null;
}

// ───────── picos de poder de todos (v3-5) ─────────

export interface PeakEvent {
  at: number;
  player: string;
  champion: string;
  side: 'ally' | 'enemy';
  kind: 'level' | 'items';
  text: string;
  /** `bad` = pico enemigo que te afecta; `good` = pico aliado; `info` = el resto. */
  tone: 'bad' | 'good' | 'info';
}

/**
 * Picos que se cruzaron entre dos snapshots: un nivel de la tabla (p. ej. «Malphite nivel 6») o una cantidad de ítems completos
 * («Kai'Sa completó 2 ítems»). Los picos enemigos van en rojo si son de tu rival de línea o de alguien que va adelantado.
 */
export function peakEvents(
  prev: readonly PowerView[] | null,
  now: readonly PowerView[],
  at: number,
  laneOpponent: string | null,
): PeakEvent[] {
  if (!prev) return [];
  const out: PeakEvent[] = [];
  for (const v of now) {
    const before = prev.find((p) => p.name === v.name);
    if (!before) continue;
    const peaks = peaksOf(v.championName);
    const matters = v.side === 'enemy' ? v.name === laneOpponent || v.kills - v.deaths >= 3 : true;
    const tone: PeakEvent['tone'] = v.side === 'ally' ? 'good' : matters ? 'bad' : 'info';
    for (const l of peaks.levels)
      if (before.level < l && v.level >= l)
        out.push({
          at,
          player: v.name,
          champion: v.championName,
          side: v.side,
          kind: 'level',
          text: `${v.championName} llegó al nivel ${l}`,
          tone,
        });
    for (const n of peaks.items)
      if (before.completed < n && v.completed >= n)
        out.push({
          at,
          player: v.name,
          champion: v.championName,
          side: v.side,
          kind: 'items',
          text: `${v.championName} completó ${n === 1 ? 'su primer ítem' : `${count(n, 'ítem', 'ítems')}`}`,
          tone,
        });
  }
  return out.slice(0, 3); // agrupa: nunca más de tres a la vez
}

/** «Tu equipo está en su pico»: al menos tres aliados con su pico de nivel o ítems cumplido. */
export function teamInPeak(views: readonly PowerView[]): boolean {
  const allies = views.filter((v) => v.side === 'ally');
  const inPeak = allies.filter((v) => {
    const pk = peaksOf(v.championName);
    return (
      pk.levels.some((l) => v.level >= l && v.level <= l + 2) ||
      pk.items.some((n) => v.completed >= n && v.completed <= n)
    );
  });
  return inPeak.length >= 3;
}
