import type {
  Champion,
  DdragonLocaleData,
  Item,
  ItemKind,
  RuneTree,
  SummonerSpell,
} from '@lolcoach/shared';
import { RawChampionFile, RawItemFile, RawRunesFile, RawSpellFile, type RawItem } from './raw';

export const DDRAGON_CDN = 'https://ddragon.leagueoflegends.com/cdn';
export const SUMMONERS_RIFT_MAP = '11';

export const MIN_LEGENDARY_GOLD = 1300;
/** Iniciales de línea (Doran, Guardián, mapamundi…): tag `Lane`, sin `into`, hasta este oro. */
export const MAX_STARTER_GOLD = 1000;
/**
 * Los ítems "reales" de la Grieta tienen id < 10000. Los de id mayor son mejoras de Ornn (32xxxx),
 * variantes de otros modos (66xxxx) y similares: no son compras normales (`purchasable: false`), pero siguen en el catálogo.
 */
export const MAX_STANDARD_ITEM_ID = 10_000;
/** Mascotas de jungla (Hatchling, Gustwalker…) y sus upgrades: cuestan poco y llevan el tag `Jungle`. */
export const MAX_JUNGLE_STARTER_GOLD = 1100;

/** Correcciones puntuales cuando la heurística se equivoca (id → tipo). */
export const ITEM_KIND_OVERRIDES: Readonly<Record<number, ItemKind>> = {
  1082: 'starter', // El Sello de la Oscuridad: inicial aunque se mejore a Mejai
  3172: 'boots', // Grebas de Armacero: botas sin el tag `Boots`
};

export function stripHtml(input: string): string {
  return input
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Nombres de las pasivas (`<passive>Nombre</passive>`) del HTML crudo de la descripción. */
export function extractPassives(html: string): string[] {
  const names = [...html.matchAll(/<passive>(.*?)<\/passive>/gis)].map((m) =>
    stripHtml(m[1] ?? ''),
  );
  return [...new Set(names.filter((n) => n.length > 0))];
}

export function classifyItem(id: number, raw: RawItem): ItemKind {
  const override = ITEM_KIND_OVERRIDES[id];
  if (override) return override;
  const tags = raw.tags;
  const hasInto = (raw.into?.length ?? 0) > 0;
  if (tags.includes('Boots')) return 'boots';
  if (tags.includes('Trinket')) return 'trinket';
  if (raw.consumed || tags.includes('Consumable')) return 'consumable';
  // Sin `into`: la Espada Larga (tag Lane) es un componente, no un inicial.
  if (!hasInto && tags.includes('Lane') && raw.gold.total <= MAX_STARTER_GOLD) return 'starter';
  if (!hasInto && tags.includes('Jungle') && raw.gold.total <= MAX_JUNGLE_STARTER_GOLD)
    return 'starter';
  if (!hasInto && raw.gold.total >= MIN_LEGENDARY_GOLD) return 'legendary';
  if (hasInto) return 'component';
  return 'other';
}

/** ¿Se puede comprar en la Grieta del Invocador? (Lo demás igual se incluye en el catálogo, pero marcado como no comprable.) */
export function isSummonersRiftPurchasable(raw: RawItem): boolean {
  return (
    raw.maps[SUMMONERS_RIFT_MAP] === true &&
    raw.gold.purchasable &&
    raw.hideFromAll !== true &&
    raw.inStore !== false
  );
}

export function normalizeItems(json: unknown, version: string): Item[] {
  const file = RawItemFile.parse(json);
  const items: Item[] = [];
  for (const [idStr, raw] of Object.entries(file.data)) {
    const id = Number(idStr);
    if (!Number.isInteger(id)) continue;
    items.push({
      id,
      name: raw.name,
      plaintext: raw.plaintext,
      description: stripHtml(raw.description),
      tags: raw.tags,
      goldBase: raw.gold.base,
      goldTotal: raw.gold.total,
      goldSell: raw.gold.sell,
      from: (raw.from ?? []).map(Number),
      into: (raw.into ?? []).map(Number),
      kind: classifyItem(id, raw),
      purchasable: id < MAX_STANDARD_ITEM_ID && isSummonersRiftPurchasable(raw),
      passives: extractPassives(raw.description),
      ...(raw.requiredChampion ? { requiredChampion: raw.requiredChampion } : {}),
      stats: raw.stats,
      icon: `${DDRAGON_CDN}/${version}/img/item/${raw.image.full}`,
    });
  }
  // Un componente cuyos únicos destinos NO son comprables en la Grieta (otros modos) ya no es "componente".
  // (`from`/`into` se conservan completos: las mejoras automáticas se detectan justamente por esas recetas.)
  const buyable = new Set(items.filter((i) => i.purchasable).map((i) => i.id));
  for (const item of items) {
    if (item.purchasable && item.kind === 'component' && !item.into.some((x) => buyable.has(x))) {
      item.kind = item.goldTotal >= MIN_LEGENDARY_GOLD ? 'legendary' : 'other';
    }
  }
  return items.sort((a, b) => a.id - b.id);
}

export function normalizeChampions(json: unknown, version: string): Champion[] {
  const file = RawChampionFile.parse(json);
  return Object.values(file.data)
    .map((c) => ({
      id: c.id,
      key: Number(c.key),
      name: c.name,
      title: c.title,
      tags: c.tags,
      partype: c.partype,
      info: c.info,
      icon: `${DDRAGON_CDN}/${version}/img/champion/${c.image.full}`,
    }))
    .sort((a, b) => a.key - b.key);
}

export function normalizeRunes(json: unknown): RuneTree[] {
  const trees = RawRunesFile.parse(json);
  const icon = (p: string) => `${DDRAGON_CDN}/img/${p}`;
  return trees.map((t) => ({
    id: t.id,
    key: t.key,
    name: t.name,
    icon: icon(t.icon),
    slots: t.slots.map((s) =>
      s.runes.map((r) => ({
        id: r.id,
        key: r.key,
        name: r.name,
        shortDesc: stripHtml(r.shortDesc),
        icon: icon(r.icon),
      })),
    ),
  }));
}

export function normalizeSpells(json: unknown, version: string): SummonerSpell[] {
  const file = RawSpellFile.parse(json);
  return Object.values(file.data)
    .map((s) => ({
      id: s.id,
      key: Number(s.key),
      name: s.name,
      description: stripHtml(s.description),
      cooldown: Number(s.cooldownBurn),
      modes: s.modes,
      icon: `${DDRAGON_CDN}/${version}/img/spell/${s.image.full}`,
    }))
    .sort((a, b) => a.key - b.key);
}

export interface RawDdragonFiles {
  champion: unknown;
  item: unknown;
  runesReforged: unknown;
  summoner: unknown;
}

export function normalizeLocale(
  locale: string,
  version: string,
  raw: RawDdragonFiles,
): DdragonLocaleData {
  return {
    locale,
    champions: normalizeChampions(raw.champion, version),
    items: normalizeItems(raw.item, version),
    runes: normalizeRunes(raw.runesReforged),
    spells: normalizeSpells(raw.summoner, version),
  };
}
