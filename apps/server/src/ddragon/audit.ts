import { isAutoUpgrade, type Item, type ItemKind } from '@lolcoach/shared';
import { MIN_LEGENDARY_GOLD } from './normalize';

export interface AuditEntry {
  id: number;
  name: string;
  kind: ItemKind;
  goldTotal: number;
  tags: string[];
  reason: string;
}

export interface ItemAudit {
  counts: Record<ItemKind, number>;
  /** Ítems cuya clasificación huele mal. Cada uno se corrige (si hace falta) con `ITEM_KIND_OVERRIDES`. */
  suspicious: AuditEntry[];
}

const KINDS: ItemKind[] = [
  'starter',
  'consumable',
  'trinket',
  'boots',
  'component',
  'legendary',
  'other',
];

/**
 * Chequeos de coherencia sobre la clasificación. Pensado para correrse contra el `item.json` real
 * (`pnpm ddragon:audit` y el test `item-classification.real.test.ts`).
 */
export function auditItems(items: readonly Item[]): ItemAudit {
  const counts = Object.fromEntries(KINDS.map((k) => [k, 0])) as Record<ItemKind, number>;
  const suspicious: AuditEntry[] = [];
  const flag = (i: Item, reason: string) =>
    suspicious.push({
      id: i.id,
      name: i.name,
      kind: i.kind,
      goldTotal: i.goldTotal,
      tags: i.tags,
      reason,
    });
  const ids = new Set(items.map((i) => i.id));

  for (const i of items) {
    counts[i.kind]++;
    if (i.id >= 10000) flag(i, 'id fuera del rango normal (¿variante de otro modo / Ornn?)');
    if (i.kind === 'legendary') {
      if (i.goldTotal < MIN_LEGENDARY_GOLD) flag(i, 'legendario por debajo del umbral de oro');
      if (i.into.some((t) => ids.has(t))) flag(i, 'legendario que todavía se mejora a otro ítem');
      if (i.tags.some((t) => ['Boots', 'Consumable', 'Trinket'].includes(t)))
        flag(i, 'legendario con tag de botas/consumible/trinket');
      if (i.tags.includes('Jungle') || i.tags.includes('Lane'))
        flag(i, 'legendario con tag Lane/Jungle (¿ítem inicial o de soporte/jungla?)');
    }
    if (i.kind === 'component' && !i.into.some((t) => ids.has(t)))
      flag(i, 'componente sin destino');
    if (i.kind === 'other' && i.goldTotal >= MIN_LEGENDARY_GOLD)
      flag(i, 'caro pero clasificado como "other"');
    if (i.kind === 'boots' && i.from.some((f) => !ids.has(f) && f !== 1001))
      flag(i, 'botas con componente desconocido');
    if (
      i.kind === 'component' &&
      i.into.some((t) => ids.has(t)) &&
      i.into.filter((t) => ids.has(t)).every((t) => items.find((x) => x.id === t)?.kind === 'boots')
    )
      flag(i, 'componente que solo lleva a botas (¿debería ser boots?)');
    if (i.kind === 'starter' && i.goldTotal > MIN_LEGENDARY_GOLD) flag(i, 'inicial demasiado caro');
  }
  return { counts, suspicious };
}

export function formatAudit(version: string | null, audit: ItemAudit): string {
  const lines = [`Auditoría de ítems — parche ${version ?? '?'}`, '', 'Conteo por tipo:'];
  for (const [k, n] of Object.entries(audit.counts)) lines.push(`  ${k.padEnd(11)} ${n}`);
  lines.push('', `Sospechosos (${audit.suspicious.length}):`);
  for (const s of audit.suspicious)
    lines.push(
      `  [${s.id}] ${s.name} → ${s.kind} (${s.goldTotal}g, tags: ${s.tags.join(',') || '-'}) — ${s.reason}`,
    );
  return lines.join('\n');
}

/** Volcado completo (un ítem por línea) agrupado por tipo, para revisar a ojo. */
export function formatAll(items: readonly Item[]): string {
  const lines: string[] = [];
  for (const kind of KINDS) {
    const group = items.filter((i) => i.kind === kind);
    lines.push('', `== ${kind} (${group.length}) ==`);
    for (const i of group)
      lines.push(
        `[${i.id}] ${i.name} | ${i.goldTotal}g | ${i.tags.join(',') || '-'} | from:${i.from.length} into:${i.into.length}${i.passives.length ? ` | pasivas: ${i.passives.join(' / ')}` : ''}${i.requiredChampion ? ` | solo ${i.requiredChampion}` : ''}`,
      );
  }
  return lines.join('\n');
}

export interface UpgradePair {
  from: Item;
  to: Item;
  /** `purchasable: false` en Data Dragon, o comprable pero sin costo extra sobre `from`. */
  reason: 'no comprable' | 'sin costo extra';
}

/**
 * Todas las mejoras automáticas que reconoce el diff (misiones de rol, ítems de soporte y compañeros de jungla que evolucionan, botas mejoradas…),
 * deducidas de las recetas de Data Dragon sobre el catálogo COMPLETO. Sirve para revisarlas a ojo con `pnpm ddragon:audit --upgrades`.
 */
export function autoUpgrades(items: readonly Item[]): UpgradePair[] {
  const byId = new Map(items.map((i) => [i.id, i]));
  const seen = new Set<string>();
  const out: UpgradePair[] = [];
  const consider = (from: Item | undefined, to: Item | undefined) => {
    if (!from || !to || to.id >= 10_000 || seen.has(`${from.id}>${to.id}`)) return; // Ornn y otros modos: se normalizan aparte
    if (!isAutoUpgrade(from, to, to.id)) return;
    seen.add(`${from.id}>${to.id}`);
    out.push({ from, to, reason: to.purchasable ? 'sin costo extra' : 'no comprable' });
  };
  for (const to of items) {
    for (const parentId of to.from) consider(byId.get(parentId), to); // la receta del nuevo lista al viejo…
  }
  for (const from of items) {
    for (const childId of from.into) consider(from, byId.get(childId)); // …o el viejo lista al nuevo en su `into`
  }
  return out.sort((a, b) => a.from.id - b.from.id || a.to.id - b.to.id);
}

export function formatUpgrades(version: string | null, pairs: readonly UpgradePair[]): string {
  const lines = [`Mejoras automáticas — parche ${version ?? '?'} (${pairs.length})`, ''];
  for (const { from, to, reason } of pairs)
    lines.push(
      `  [${from.id}] ${from.name} (${from.kind}, ${from.goldTotal}g) → [${to.id}] ${to.name} (${to.kind}, ${to.goldTotal}g, ${reason}${to.tags.length ? `; ${to.tags.join(',')}` : ''})`,
    );
  return lines.join('\n');
}
