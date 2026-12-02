import raw from './jungle-camps.json';

export type MapSide = 'blue' | 'red';
export interface Camp {
  id: string;
  label: string;
  x: number;
  y: number;
}
export const JUNGLE_CAMPS: { radius: number; camps: Record<MapSide, Camp[]> } = raw;
export const MAP_SIZE = 14870;

/** Lado del mapa según el equipo de la partida (`100` / `ORDER` = azul). */
export const sideOf = (team: number | string): MapSide =>
  team === 100 || team === 'ORDER' ? 'blue' : 'red';

/** Campamento más cercano a una posición (si está dentro del radio). */
export function campAt(side: MapSide, x: number, y: number): Camp | null {
  let best: { c: Camp; d: number } | null = null;
  for (const c of JUNGLE_CAMPS.camps[side]) {
    const d = Math.hypot(c.x - x, c.y - y);
    if (d <= JUNGLE_CAMPS.radius && (!best || d < best.d)) best = { c, d };
  }
  return best?.c ?? null;
}

/** Lo mínimo de un cuadro del timeline de match-v5 que hace falta (por minuto). */
export interface JgFrame {
  timestamp: number;
  participantFrames?: Record<
    string,
    { position?: { x: number; y: number }; jungleMinionsKilled?: number }
  >;
  events?: Array<{
    type: string;
    timestamp: number;
    killerId?: number;
    assistingParticipantIds?: number[];
  }>;
}

export interface JungleRoute {
  /** Campamentos en el orden en que se limpiaron (primeros 5 minutos): `blue>gromp>wolves`. */
  route: string[];
  /** Minuto del primer gank o cangrejo (el primero de los dos); `null` si no se pudo ver. */
  firstMin: number | null;
}

/**
 * Ruta de apertura de un jungla desde el timeline: en cada minuto (hasta el 5) donde subió su conteo de monstruos de jungla, el campamento más
 * cercano a su posición. El primer gank es el primer asesinato/asistencia suyo antes del minuto 8; el primer cangrejo, la primera vez que limpia uno.
 * Las posiciones de los campamentos son aproximadas (`jungle-camps.json`).
 */
export function jungleRoute(
  frames: readonly JgFrame[],
  participantId: number,
  side: MapSide,
): JungleRoute | null {
  const id = String(participantId);
  const route: string[] = [];
  let prev = 0;
  let firstScuttle: number | null = null;
  for (const f of frames) {
    const minute = Math.floor(f.timestamp / 60_000);
    if (minute < 1 || minute > 5) continue;
    const pf = f.participantFrames?.[id];
    if (!pf?.position) continue;
    const killed = pf.jungleMinionsKilled ?? 0;
    if (killed > prev) {
      const camp = campAt(side, pf.position.x, pf.position.y);
      if (camp && route.at(-1) !== camp.id) route.push(camp.id);
      if (camp?.id.startsWith('scuttle') && firstScuttle === null) firstScuttle = minute;
    }
    prev = Math.max(prev, killed);
  }
  if (route.length < 2) return null; // sin una ruta reconocible no se guarda nada
  let firstGank: number | null = null;
  for (const f of frames)
    for (const e of f.events ?? []) {
      if (e.type !== 'CHAMPION_KILL' || e.timestamp >= 8 * 60_000) continue;
      if (e.killerId === participantId || (e.assistingParticipantIds ?? []).includes(participantId))
        firstGank = Math.min(firstGank ?? Infinity, Math.floor(e.timestamp / 60_000));
    }
  const firsts = [firstScuttle, firstGank].filter((n): n is number => n !== null);
  return { route, firstMin: firsts.length ? Math.min(...firsts) : null };
}

/** Clave de ruta para agrupar: `blue:blue>gromp>wolves`. */
export const routeKey = (side: MapSide, route: readonly string[]) => `${side}:${route.join('>')}`;

export interface RouteStat {
  side: MapSide;
  route: string[];
  games: number;
  wins: number;
  winrate: number;
  /** Minuto típico (mediana) del primer gank o cangrejo con esa ruta. */
  firstMin: number | null;
}

/** Posición normalizada (0–1) para dibujar el minimapa (y crece hacia arriba). */
export const toMap = (x: number, y: number): { x: number; y: number } => ({
  x: x / MAP_SIZE,
  y: 1 - y / MAP_SIZE,
});
