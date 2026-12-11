import type { TierRow } from './useExplorer';

export interface MergedRow extends TierRow {
  /** Otros roles del mismo campeón con muestra (para el indicador «+1 rol»). */
  otherRoles: string[];
}

/**
 * «Todos los roles»: cada campeón una sola vez, en su rol principal (el de mayor uso en el rol), con la lista de sus otros roles.
 * Con un rol elegido (o en los modos sin roles) la lista queda como viene.
 */
export function mergeByChampion(rows: readonly TierRow[], allRoles: boolean): MergedRow[] {
  if (!allRoles) return rows.map((r) => ({ ...r, otherRoles: [] }));
  const best = new Map<number, TierRow>();
  for (const r of rows) {
    const cur = best.get(r.championId);
    if (!cur || r.share > cur.share || (r.share === cur.share && r.games > cur.games))
      best.set(r.championId, r);
  }
  return [...best.values()].map((r) => ({
    ...r,
    otherRoles: rows
      .filter((o) => o.championId === r.championId && o.role !== r.role)
      .sort((a, b) => b.share - a.share)
      .map((o) => o.role),
  }));
}
