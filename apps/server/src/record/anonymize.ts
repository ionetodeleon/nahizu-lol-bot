/** Anonimización de lo que graba `pnpm record`: los fixtures van al repo y no deben llevar nombres ni ids de personas reales. */

type Json = null | boolean | number | string | Json[] | { [k: string]: Json };

const CHAMP_SELECT_DROP = new Set([
  'summonerId',
  'puuid',
  'obfuscatedPuuid',
  'obfuscatedSummonerId',
  'summonerInternalName',
  'summonerName',
  'gameName',
  'tagLine',
  'displayName',
  'internalName',
  'accountId',
]);

/** Quita todo identificador de persona del JSON crudo de `/lol-champ-select/v1/session`. */
export function anonymizeChampSelect(raw: unknown): unknown {
  const walk = (v: unknown): unknown => {
    if (Array.isArray(v)) return v.map(walk);
    if (v && typeof v === 'object')
      return Object.fromEntries(
        Object.entries(v as Record<string, unknown>)
          .filter(([k]) => !CHAMP_SELECT_DROP.has(k))
          .map(([k, val]) => [k, walk(val)]),
      );
    return v;
  };
  return walk(raw);
}

interface RawPlayerNames {
  riotId?: string;
  riotIdGameName?: string;
  summonerName?: string;
  team?: string;
}

/**
 * Reemplaza nombres de invocador/Riot ID por `Jugador#LAS` (el activo), `Aliado N#LAS` y `Rival N#LAS`
 * en `allgamedata`, incluyendo los textos de `events` (KillerName, VictimName, etc.).
 * Con `keepNames` devuelve el JSON sin tocar.
 */
export function anonymizeAllGameData(raw: unknown, keepNames = false): unknown {
  if (keepNames || !raw || typeof raw !== 'object') return raw;
  const data = raw as { activePlayer?: RawPlayerNames; allPlayers?: RawPlayerNames[] };
  const players = data.allPlayers ?? [];
  const activeId = data.activePlayer?.riotId || data.activePlayer?.summonerName || '';
  const me = players.find((p) => (p.riotId || p.summonerName) === activeId);
  const myTeam = me?.team;

  const map = new Map<string, string>();
  let ally = 0;
  let foe = 0;
  const add = (from: string | undefined, to: string) => {
    if (from && from.length >= 2) map.set(from, to);
  };
  for (const p of players) {
    const isMe = p === me;
    const label = isMe ? 'Jugador' : p.team === myTeam ? `Aliado ${++ally}` : `Rival ${++foe}`;
    const full = `${label}#LAS`;
    add(p.riotId, full);
    add(p.riotIdGameName, label);
    add(p.summonerName, label);
  }
  // Más largos primero: "Nombre#TAG" antes que "Nombre".
  const entries = [...map.entries()].sort((a, b) => b[0].length - a[0].length);
  const scrub = (s: string): string => {
    const exact = map.get(s);
    if (exact !== undefined) return exact;
    let out = s;
    for (const [from, to] of entries)
      if (out.includes(from) && from.length >= 3) out = out.split(from).join(to);
    return out;
  };
  const walk = (v: Json): Json => {
    if (typeof v === 'string') return scrub(v);
    if (Array.isArray(v)) return v.map(walk);
    if (v && typeof v === 'object')
      return Object.fromEntries(Object.entries(v).map(([k, val]) => [k, walk(val)]));
    return v;
  };
  return walk(raw as Json);
}
