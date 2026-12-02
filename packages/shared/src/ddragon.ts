import { z } from 'zod';

/** Tipo de ítem según cómo lo trata el coach (derivado de Data Dragon). */
export const ItemKind = z.enum([
  'starter',
  'consumable',
  'trinket',
  'boots',
  'component',
  'legendary',
  'other',
]);
export type ItemKind = z.infer<typeof ItemKind>;

export const Item = z.object({
  id: z.number().int(),
  name: z.string(),
  plaintext: z.string().default(''),
  /** Descripción con las etiquetas HTML de Data Dragon ya removidas. */
  description: z.string().default(''),
  tags: z.array(z.string()),
  goldBase: z.number(),
  goldTotal: z.number(),
  goldSell: z.number(),
  /** Componentes directos (ids). */
  from: z.array(z.number().int()),
  /** Ítems que se construyen a partir de este (ids). */
  into: z.array(z.number().int()),
  kind: ItemKind,
  /**
   * Comprable en la Grieta del Invocador. Los demás (mejoras de misiones de rol, ítems de soporte/jungla que evolucionan, mejoras de Ornn, otros modos)
   * **existen y tienen nombre e ícono**, pero nunca son candidatos del motor.
   */
  purchasable: z.boolean().default(true),
  /** Nombres de las pasivas (`<passive>`). Dos ítems con la misma pasiva no se acumulan: el motor no recomienda ambos. */
  passives: z.array(z.string()).default([]),
  /** Ítem exclusivo de un campeón (id de Data Dragon, p. ej. `Viktor`). */
  requiredChampion: z.string().optional(),
  stats: z.record(z.string(), z.number()).default({}),
  icon: z.string(),
});
export type Item = z.infer<typeof Item>;

/** Versión liviana de un ítem (nombre, ícono, tipo) para la web: el catálogo completo trae cientos de ítems con descripciones largas. */
export type ItemLite = Pick<Item, 'id' | 'name' | 'icon' | 'kind' | 'goldTotal' | 'purchasable'>;
export const toItemLite = (i: Item): ItemLite => ({
  id: i.id,
  name: i.name,
  icon: i.icon,
  kind: i.kind,
  goldTotal: i.goldTotal,
  purchasable: i.purchasable,
});

export const ChampionClass = z.enum(['Fighter', 'Tank', 'Mage', 'Assassin', 'Marksman', 'Support']);
export type ChampionClass = z.infer<typeof ChampionClass>;

export const Champion = z.object({
  /** Clave string de Data Dragon, p. ej. `Yone`, `MonkeyKing`. Se usa para los íconos. */
  id: z.string(),
  /** Id numérico (el que usan LCU y Live API). */
  key: z.number().int(),
  name: z.string(),
  title: z.string(),
  tags: z.array(z.string()),
  partype: z.string(),
  info: z.object({
    attack: z.number(),
    defense: z.number(),
    magic: z.number(),
    difficulty: z.number(),
  }),
  icon: z.string(),
});
export type Champion = z.infer<typeof Champion>;

export const Rune = z.object({
  id: z.number().int(),
  key: z.string(),
  name: z.string(),
  shortDesc: z.string(),
  icon: z.string(),
});
export type Rune = z.infer<typeof Rune>;

export const RuneTree = z.object({
  id: z.number().int(),
  key: z.string(),
  name: z.string(),
  icon: z.string(),
  /** slots[0] = runas clave; slots[1..3] = filas del árbol. */
  slots: z.array(z.array(Rune)),
});
export type RuneTree = z.infer<typeof RuneTree>;

export const SummonerSpell = z.object({
  id: z.string(),
  key: z.number().int(),
  name: z.string(),
  description: z.string(),
  cooldown: z.number(),
  modes: z.array(z.string()),
  icon: z.string(),
});
export type SummonerSpell = z.infer<typeof SummonerSpell>;

export const DdragonLocaleData = z.object({
  locale: z.string(),
  champions: z.array(Champion),
  /** Solo ítems comprables en Grieta del Invocador. */
  items: z.array(Item),
  runes: z.array(RuneTree),
  spells: z.array(SummonerSpell),
});
export type DdragonLocaleData = z.infer<typeof DdragonLocaleData>;

export const DdragonStatus = z.object({
  version: z.string().nullable(),
  locales: z.array(z.string()),
  counts: z
    .object({ champions: z.number(), items: z.number(), runes: z.number(), spells: z.number() })
    .nullable(),
  source: z.enum(['network', 'cache', 'none']),
});
export type DdragonStatus = z.infer<typeof DdragonStatus>;
