import type { Champion, Item } from '../ddragon';
import type { ThreatProfile } from '../recommendation';
import type { ItemIndex } from '../items';
import { ANTI, EXCLUDED_CANDIDATES } from './kits';
import type { MetaProvider } from './meta';
import { thresholdsFor } from './threat';

export type ChampionRole = 'ad' | 'ap' | 'tank' | 'support' | 'hybrid';
export interface ItemFlags {
  ad: boolean;
  ap: boolean;
  tank: boolean;
  support: boolean;
}

/** (`AttackSpeed` no cuenta: lo traen también ítems de soporte como el Pebetero Ardiente.) */
const AD_TAGS = ['Damage', 'CriticalStrike', 'ArmorPenetration'];
const AP_TAGS = ['SpellDamage', 'MagicPenetration'];
const TANK_TAGS = ['Health', 'Armor', 'SpellBlock'];
const SUPPORT_TAGS = ['Aura', 'ManaRegen'];
const any = (item: Item, tags: readonly string[]) => item.tags.some((t) => tags.includes(t));

export function itemFlags(item: Item): ItemFlags {
  return {
    ad: any(item, AD_TAGS),
    ap: any(item, AP_TAGS),
    tank: any(item, TANK_TAGS),
    support: any(item, SUPPORT_TAGS),
  };
}

/** Rol de build del campeón: por su clase principal y por su daño dominante (ataque vs magia de Data Dragon). */
export function championRole(champion: Champion | undefined): ChampionRole {
  if (!champion) return 'hybrid';
  const primary = champion.tags[0];
  if (primary === 'Support') return 'support';
  if (primary === 'Tank') return 'tank';
  const { attack, magic } = champion.info;
  if (magic >= attack + 2) return 'ap';
  if (attack >= magic + 2) return 'ad';
  return 'hybrid';
}

/** ¿Tiene sentido este ítem para este rol? (Filtro duro; el puntaje decide el orden.) */
export function eligibleFor(role: ChampionRole, f: ItemFlags): boolean {
  if (!f.ad && !f.ap && !f.tank && !f.support) return true; // utilidad pura (p. ej. botas de lucidez)
  switch (role) {
    case 'ad':
      return f.ad || (f.tank && !f.ap && !f.support);
    case 'ap':
      return f.ap || (f.tank && !f.ad && !f.support);
    case 'tank':
      return f.tank || f.support;
    case 'support':
      return !f.ad || f.support;
    case 'hybrid':
      return true;
  }
}

export interface ScoreReason {
  code:
    | 'fit'
    | 'vs_magic'
    | 'vs_physical'
    | 'vs_armor'
    | 'vs_magic_resist'
    | 'vs_healing'
    | 'vs_shields'
    | 'vs_cc'
    | 'vs_burst'
    | 'vs_crit'
    | 'aram_sustain'
    | 'progress'
    | 'meta';
  /** Contribución al puntaje. */
  value: number;
  /** Dato para el texto (p. ej. % de daño mágico, winrate, partidas). */
  detail?: number;
  detail2?: number;
}

export interface ScoredItem {
  item: Item;
  score: number;
  reasons: ScoreReason[];
}

export interface ScoreContext {
  role: ChampionRole;
  threat: ThreatProfile;
  championKey: number | null;
  position: string;
  /** Fracción (0–1) del ítem que ya tengo en componentes. */
  progress: (item: Item) => number;
  meta?: MetaProvider | undefined;
}

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

/**
 * Puntaje heurístico (0–100) de un ítem contra el perfil de amenaza. Base 50; suma por encajar con el rol,
 * por contrarrestar rasgos del rival y por llevar progreso de componentes. Cada aporte queda registrado en `reasons`.
 */
export function scoreItem(item: Item, ctx: ScoreContext): ScoredItem {
  const { threat, role } = ctx;
  const f = itemFlags(item);
  const reasons: ScoreReason[] = [];
  const add = (r: ScoreReason) => {
    if (r.value !== 0) reasons.push(r);
  };

  const fits =
    (role === 'ad' && f.ad) ||
    (role === 'ap' && f.ap) ||
    (role === 'tank' && f.tank) ||
    (role === 'support' && f.support);
  if (fits) add({ code: 'fit', value: 8 });

  const squishy = role !== 'tank';
  const magic = threat.damage.ap;
  const phys = threat.damage.ad;
  if (item.tags.includes('SpellBlock') && magic >= 0.45)
    add({ code: 'vs_magic', value: Math.round(22 * magic), detail: magic });
  if (item.tags.includes('Armor') && phys >= 0.45)
    add({ code: 'vs_physical', value: Math.round(22 * phys), detail: phys });

  if (
    f.ad &&
    item.tags.includes('ArmorPenetration') &&
    threat.armor >= thresholdsFor(threat.mode).penetration
  )
    add({
      code: 'vs_armor',
      value: Math.round(clamp(4 * threat.armor, 0, 16)),
      detail: threat.armor,
    });
  if (
    item.tags.includes('MagicPenetration') &&
    threat.magicResist >= thresholdsFor(threat.mode).penetration
  )
    add({
      code: 'vs_magic_resist',
      value: Math.round(clamp(4 * threat.magicResist, 0, 16)),
      detail: threat.magicResist,
    });

  if (ANTI.heal.has(item.id) && threat.healing >= 1.5)
    add({
      code: 'vs_healing',
      value: threat.healing >= thresholdsFor(threat.mode).heavyHealing ? 18 : 12,
      detail: threat.healing,
    });
  if (ANTI.shield.has(item.id) && threat.shields >= 3)
    add({ code: 'vs_shields', value: 10, detail: threat.shields });
  if ((item.tags.includes('Tenacity') || ANTI.cc.has(item.id)) && threat.hardCc >= 5)
    add({
      code: 'vs_cc',
      value: Math.round(clamp(2 * threat.hardCc, 0, 12)),
      detail: threat.hardCc,
    });
  if (ANTI.burst.has(item.id) && threat.burstThreats.length > 0 && squishy)
    add({
      code: 'vs_burst',
      // Pesa por cuántos asesinos hay Y qué tan adelantados están (un asesino atrasado casi no suma).
      value:
        8 +
        3 * Math.min(3, Math.max(1, Math.round(threat.burstWeight || threat.burstThreats.length))),
      detail: threat.burstThreats.length,
    });
  if (ANTI.crit.has(item.id) && threat.critUsers.length >= thresholdsFor(threat.mode).critUsers)
    add({ code: 'vs_crit', value: 12, detail: threat.critUsers.length });

  // ARAM: sin vuelta a base ni curación de la línea, el sustain (vida robada, vampirismo, regeneración) rinde más.
  if (
    threat.mode === 'ARAM' &&
    (item.tags.includes('LifeSteal') ||
      item.tags.includes('SpellVamp') ||
      item.tags.includes('HealthRegen'))
  )
    add({ code: 'aram_sustain', value: 6 });

  const progress = ctx.progress(item);
  if (progress > 0) add({ code: 'progress', value: Math.round(40 * progress), detail: progress });

  if (ctx.meta && ctx.championKey !== null) {
    const stat = ctx.meta.itemStat(item.id, {
      championKey: ctx.championKey,
      position: ctx.position,
      tags: threat.tags,
    });
    if (stat?.reliable)
      add({
        code: 'meta',
        value: Math.round(clamp((stat.winrate - (stat.baseWinrate ?? 0.5)) * 150, -12, 18)),
        detail: stat.winrate,
        detail2: stat.games,
      });
  }

  const score = clamp(50 + reasons.reduce((a, r) => a + r.value, 0), 0, 100);
  return { item, score, reasons };
}

export interface CandidateFilter {
  championId: string | undefined;
  role: ChampionRole;
  /** Ids (normalizados) de lo que ya tengo. */
  ownedIds: ReadonlySet<number>;
  index: ItemIndex;
}

/**
 * Mejoras "de evento": cuestan lo mismo (o menos) que el único componente que las arma. Se obtienen gratis por un evento del mapa
 * (p. ej. las botas con pasivas "Noxiana"), no se compran: no son recomendables.
 */
export function isFreeUpgrade(item: Item, index: ItemIndex): boolean {
  if (item.from.length !== 1) return false;
  const parent = index.get(item.from[0] ?? -1);
  return !!parent && item.goldTotal <= parent.goldTotal;
}

/** ¿Comparte una pasada con algún legendario YA comprado (no se acumulan)? Los componentes no cuentan: se arman con ellos. */
export function passiveConflict(item: Item, ownedIds: Iterable<number>, index: ItemIndex): boolean {
  const ownedPassives = new Set<string>();
  for (const id of ownedIds) {
    const owned = index.get(id);
    if (owned?.kind === 'legendary') for (const p of owned.passives) ownedPassives.add(p);
  }
  return item.passives.some((p) => ownedPassives.has(p));
}

/**
 * Legendarios válidos: comprables, del campeón, no repetidos, que encajen con el rol y sin pasivas en conflicto con mis
 * ítems COMPLETOS. (Los componentes no cuentan: Tiamat comparte "Hender" con las hidras y es justo con lo que se arman.)
 */
export function legendaryCandidates(f: CandidateFilter): Item[] {
  const ownedPassives = new Set<string>();
  for (const id of f.ownedIds) {
    const owned = f.index.get(id);
    if (owned?.kind === 'legendary') for (const p of owned.passives) ownedPassives.add(p);
  }
  return f.index.all.filter(
    (i) =>
      i.kind === 'legendary' &&
      !EXCLUDED_CANDIDATES.has(i.id) &&
      !f.ownedIds.has(i.id) &&
      (!i.requiredChampion || i.requiredChampion === f.championId) &&
      !isFreeUpgrade(i, f.index) &&
      !i.passives.some((p) => ownedPassives.has(p)) &&
      eligibleFor(f.role, itemFlags(i)),
  );
}

/** Botas de nivel 2 en adelante (las básicas no se recomiendan por sí solas). */
export function bootsCandidates(f: CandidateFilter): Item[] {
  return f.index.all.filter(
    (i) =>
      i.kind === 'boots' &&
      i.goldTotal >= 900 &&
      !f.ownedIds.has(i.id) &&
      !isFreeUpgrade(i, f.index) &&
      eligibleFor(f.role, itemFlags(i)),
  );
}

/** Orden: puntaje desc, luego más caro (suele ser más fuerte) y por id para que sea determinístico. */
export const byScore = (a: ScoredItem, b: ScoredItem) =>
  b.score - a.score || b.item.goldTotal - a.item.goldTotal || a.item.id - b.item.id;
