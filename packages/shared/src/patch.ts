/**
 * Nombre oficial de un parche. Data Dragon numera por temporada (`16.23.1`), pero desde la temporada 15 Riot nombra los parches por AÑO
 * (`25.x`, `26.x`: temporada + 10): así lo llaman MetaSRC, u.gg y el cliente. Antes de la temporada 15 los dos nombres coinciden.
 * Es una deducción por la regla de nombres, no un dato de la API: por eso la UI muestra los dos.
 */
export const OFFICIAL_PATCH_FROM_SEASON = 15;

/** `16.23.1` o `16.23` → `26.23` (o `null` si no se puede deducir). */
export function officialPatchName(ddragonPatch: string): string | null {
  const m = /^(\d+)\.(\d+)/.exec(ddragonPatch);
  if (!m) return null;
  const season = Number(m[1]);
  const minor = m[2]!;
  return season >= OFFICIAL_PATCH_FROM_SEASON ? `${season + 10}.${minor}` : `${season}.${minor}`;
}

/** Cómo mostrar un parche: "26.23 (16.23)"; si los dos nombres coinciden, solo uno. */
export function patchLabel(ddragonPatch: string): string {
  const short = /^(\d+\.\d+)/.exec(ddragonPatch)?.[1] ?? ddragonPatch;
  const official = officialPatchName(ddragonPatch);
  return official && official !== short ? `${official} (${short})` : short;
}
