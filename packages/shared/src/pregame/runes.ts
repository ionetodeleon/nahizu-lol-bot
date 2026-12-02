import type { Champion, RuneTree } from '../ddragon';
import type { RunePage } from '../recommendation';

/**
 * Fragmentos de estadísticas permitidos por fila (ofensivo, flexible, defensivo). Son los de los parches recientes; si Riot los cambia, el
 * validador lo detecta (la LCU también rechazaría la página) y se cae a la página por defecto.
 */
export const SHARD_ROWS: readonly [readonly number[], readonly number[], readonly number[]] = [
  [5005, 5007, 5008], // velocidad de ataque, aceleración de habilidades, adaptativo
  [5001, 5008, 5010, 5011], // vida escalable, adaptativo, velocidad de movimiento, vida
  [5001, 5011, 5013], // vida escalable, vida, tenacidad/resistencia a ralentizaciones
];
export const DEFAULT_SHARDS: [number, number, number] = [5008, 5008, 5011];

/** Árbol principal por clase cuando no hay meta (ids de estilo de Riot: 8000 Precisión, 8100 Dominación, 8200 Brujería, 8300 Inspiración, 8400 Valor). */
const PRIMARY_BY_CLASS: Array<[tag: string, primary: number, secondary: number]> = [
  ['Marksman', 8000, 8300],
  ['Assassin', 8100, 8000],
  ['Mage', 8200, 8100],
  ['Tank', 8400, 8000],
  ['Support', 8400, 8200],
  ['Fighter', 8000, 8400],
];

export interface ParsedRunePage {
  primaryStyleId: number;
  primaryPerkIds: number[];
  subStyleId: number;
  subPerkIds: number[];
  shardIds: number[];
}

/** Interpreta la clave de página de la meta: `estilo:r1,r2,r3,r4|subestilo:s1,s2|ofensivo,flex,defensivo` (ver `runePageKey`). */
export function parseRunePageKey(key: string): ParsedRunePage | null {
  const parts = key.split('|');
  if (parts.length !== 3) return null;
  const side = (s: string) => {
    const [style, perks = ''] = s.split(':');
    return {
      style: Number(style),
      perks: perks.split(',').filter(Boolean).map(Number),
    };
  };
  const a = side(parts[0]!);
  const b = side(parts[1]!);
  const shards = parts[2]!.split(',').filter(Boolean).map(Number);
  const nums = [a.style, b.style, ...a.perks, ...b.perks, ...shards];
  if (nums.some((n) => !Number.isInteger(n) || n <= 0)) return null;
  return {
    primaryStyleId: a.style,
    primaryPerkIds: a.perks,
    subStyleId: b.style,
    subPerkIds: b.perks,
    shardIds: shards,
  };
}

export function toRunePage(p: ParsedRunePage, name: string): RunePage | null {
  if (p.primaryPerkIds.length !== 4 || p.subPerkIds.length !== 2 || p.shardIds.length !== 3)
    return null;
  return {
    name,
    primaryStyleId: p.primaryStyleId,
    subStyleId: p.subStyleId,
    selectedPerkIds: [...p.primaryPerkIds, ...p.subPerkIds],
    statShardIds: p.shardIds,
  };
}

/**
 * Validador estricto de una página de runas contra Data Dragon: árbol principal (clave + una por fila), secundario distinto con 2 runas de
 * filas distintas (sin clave) y 3 fragmentos válidos. Devuelve los problemas en español (vacío = válida).
 */
export function validateRunePage(page: RunePage, trees: readonly RuneTree[]): string[] {
  const problems: string[] = [];
  const primary = trees.find((t) => t.id === page.primaryStyleId);
  const sub = trees.find((t) => t.id === page.subStyleId);
  if (!primary) problems.push(`el árbol principal ${page.primaryStyleId} no existe`);
  if (!sub) problems.push(`el árbol secundario ${page.subStyleId} no existe`);
  if (primary && sub && primary.id === sub.id)
    problems.push('el árbol secundario no puede ser el mismo que el principal');
  if (new Set(page.selectedPerkIds).size !== page.selectedPerkIds.length)
    problems.push('hay runas repetidas');
  if (primary) {
    page.selectedPerkIds.slice(0, 4).forEach((id, row) => {
      if (!(primary.slots[row] ?? []).some((r) => r.id === id))
        problems.push(`la runa ${id} no es de la fila ${row} del árbol ${primary.name}`);
    });
  }
  if (sub) {
    const rows = page.selectedPerkIds.slice(4, 6).map((id) => {
      const row = sub.slots.findIndex((s, i) => i > 0 && s.some((r) => r.id === id));
      if (row < 0) problems.push(`la runa ${id} no es una runa menor del árbol ${sub.name}`);
      return row;
    });
    if (rows.length === 2 && rows[0] === rows[1] && rows[0]! > 0)
      problems.push('las dos runas secundarias son de la misma fila');
  }
  page.statShardIds.forEach((id, i) => {
    if (!SHARD_ROWS[i]?.includes(id))
      problems.push(`el fragmento ${id} no es válido en la fila ${i + 1}`);
  });
  return problems;
}

/** Página por defecto (sin meta o si la de la meta es inválida): la primera runa de cada fila del árbol típico de la clase del campeón. */
export function defaultRunePage(
  champion: Champion | undefined,
  trees: readonly RuneTree[],
  name: string,
): RunePage | null {
  const rule =
    PRIMARY_BY_CLASS.find(([tag]) => champion?.tags.includes(tag)) ?? PRIMARY_BY_CLASS[5]!;
  const primary = trees.find((t) => t.id === rule[1]);
  const sub = trees.find((t) => t.id === rule[2]);
  if (!primary || !sub) return null;
  const main = [0, 1, 2, 3].map((row) => primary.slots[row]?.[0]?.id);
  const minor = [1, 2].map((row) => sub.slots[row]?.[0]?.id);
  const perks = [...main, ...minor];
  if (perks.some((p) => p === undefined)) return null;
  const page: RunePage = {
    name,
    primaryStyleId: primary.id,
    subStyleId: sub.id,
    selectedPerkIds: perks as number[],
    statShardIds: [...DEFAULT_SHARDS],
  };
  return validateRunePage(page, trees).length === 0 ? page : null;
}

/** Devuelve la página si es válida; si no, la página por defecto (`repaired: true`) y qué estaba mal. `null` si ni siquiera hay datos de runas. */
export function repairRunePage(
  page: RunePage | null,
  champion: Champion | undefined,
  trees: readonly RuneTree[],
  name: string,
): { page: RunePage; repaired: boolean; problems: string[] } | null {
  if (page) {
    const problems = validateRunePage(page, trees);
    if (problems.length === 0) return { page, repaired: false, problems };
    const fallback = defaultRunePage(champion, trees, name);
    return fallback ? { page: fallback, repaired: true, problems } : null;
  }
  const fallback = defaultRunePage(champion, trees, name);
  return fallback ? { page: fallback, repaired: true, problems: ['sin datos de la meta'] } : null;
}
