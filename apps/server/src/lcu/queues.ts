/** Colas del cliente (`/lol-game-queues/v1/queues`): id, nombre y si están disponibles ahora. Solo lectura. */
import {
  EXCLUDED_QUEUES,
  MODE_PROFILES,
  MODE_QUEUES,
  PROFILE_NAME,
  type ModeProfile,
} from '@lolcoach/shared';

export interface QueueInfo {
  id: number;
  name: string;
  gameMode: string;
  /** `Available` = se puede jugar ahora; otro texto = el motivo por el que no (nivel, rotación, mantenimiento…). */
  availability: string;
  active: boolean;
  isCustom: boolean;
  /** Perfil de meta al que corresponde (por id conocido o por `gameMode`), si hay. */
  profile: ModeProfile | null;
  /** El id está en `MODE_QUEUES` (lo que recolecta la meta). */
  known: boolean;
  /** Clash u otra cola que la meta NO recolecta aunque su modo coincida. */
  excluded: boolean;
}

const GAME_MODE_PROFILE: Record<string, ModeProfile> = {
  ARAM: 'aram',
  KIWI: 'mayhem',
  URF: 'urf',
  ARURF: 'urf',
  CHERRY: 'arena',
};

const asStr = (v: unknown): string => (typeof v === 'string' ? v : '');

export function parseQueues(raw: unknown): QueueInfo[] {
  if (!Array.isArray(raw)) return [];
  const out: QueueInfo[] = [];
  for (const q of raw) {
    if (!q || typeof q !== 'object') continue;
    const r = q as Record<string, unknown>;
    const id = Number(r.id);
    if (!Number.isInteger(id)) continue;
    const gameMode = asStr(r.gameMode);
    const availability = asStr(r.queueAvailability) || (r.isEnabled === false ? 'Disabled' : '?');
    const excluded = EXCLUDED_QUEUES.includes(id);
    const byId = excluded ? null : (MODE_PROFILES.find((m) => MODE_QUEUES[m].includes(id)) ?? null);
    out.push({
      id,
      name: asStr(r.name) || asStr(r.shortName) || asStr(r.description) || `Cola ${id}`,
      gameMode,
      availability,
      active: availability === 'Available',
      isCustom: r.isCustom === true,
      profile: excluded ? null : (byId ?? GAME_MODE_PROFILE[gameMode.toUpperCase()] ?? null),
      known: byId !== null,
      excluded,
    });
  }
  return out.sort((a, b) => a.id - b.id);
}

/** Texto de `pnpm queues:list`: los modos de la meta primero, con el veredicto, y después el resto de las colas. */
export function formatQueues(queues: QueueInfo[]): string[] {
  const lines: string[] = [];
  const mark = (q: QueueInfo) => (q.active ? '✓ activa ' : '✗ no     ');
  lines.push('Modos que recolecta la meta:');
  for (const m of MODE_PROFILES) {
    const own = queues.filter((q) => q.profile === m);
    const clashOnly =
      own.length === 0 &&
      queues.some(
        (q) =>
          q.excluded &&
          q.gameMode.toUpperCase() in GAME_MODE_PROFILE &&
          GAME_MODE_PROFILE[q.gameMode.toUpperCase()] === m &&
          q.active,
      );
    const active = own.filter((q) => q.active);
    const verdict = clashOnly
      ? 'solo hay colas de Clash activas (no se recolectan): en espera'
      : own.length === 0
        ? 'el cliente NO lista ninguna cola de este modo (¿fuera de rotación?)'
        : active.length > 0
          ? `activo ahora (${active.map((q) => q.id).join(', ')})`
          : 'listado pero NO disponible ahora';
    lines.push(`  ${PROFILE_NAME[m].padEnd(10)} ${verdict}`);
    for (const id of MODE_QUEUES[m])
      if (!queues.some((q) => q.id === id))
        lines.push(`      · la cola ${id} que usa la meta no existe en tu cliente`);
    for (const q of own.filter((x) => !x.known))
      lines.push(
        `      · cola ${q.id} («${q.name}») no está en MODE_QUEUES: la meta la descubre sola o hay que sumarla`,
      );
  }
  lines.push('', 'Todas las colas del cliente (id · estado · modo · nombre):');
  for (const q of queues.filter((x) => !x.isCustom))
    lines.push(
      `  ${String(q.id).padStart(5)}  ${mark(q)} ${q.gameMode.padEnd(10)} ${q.name}${q.active ? '' : ` [${q.availability}]`}`,
    );
  return lines;
}
