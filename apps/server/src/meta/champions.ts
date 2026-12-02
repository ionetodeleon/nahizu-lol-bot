import type { Champion } from '@lolcoach/shared';

const norm = (s: string) =>
  s
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');

/**
 * Resuelve una lista de campeones escritos como el usuario quiera ("Yone", "Wukong", "kai'sa", "Lee Sin", "777") a sus ids numéricos.
 * Acepta el id de Data Dragon (`MonkeyKing`) y el nombre visible; ignora tildes, mayúsculas y signos.
 */
export function resolveChampions(
  names: readonly string[],
  champions: readonly Champion[],
): { keys: Set<number>; unknown: string[] } {
  const byNorm = new Map<string, number>();
  for (const c of champions) {
    byNorm.set(norm(c.id), c.key);
    byNorm.set(norm(c.name), c.key);
    byNorm.set(String(c.key), c.key);
  }
  const keys = new Set<number>();
  const unknown: string[] = [];
  for (const n of names) {
    const k = byNorm.get(norm(n));
    if (k === undefined) unknown.push(n);
    else keys.add(k);
  }
  return { keys, unknown };
}
