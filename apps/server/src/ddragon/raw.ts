import { z } from 'zod';

/** Schemas laxos de los JSON crudos de Data Dragon (solo lo que usamos). */

export const RawVersions = z.array(z.string()).min(1);

const RawImage = z.object({ full: z.string() });

export const RawItem = z.object({
  name: z.string(),
  description: z.string().default(''),
  plaintext: z.string().default(''),
  from: z.array(z.string()).optional(),
  into: z.array(z.string()).optional(),
  gold: z.object({
    base: z.number(),
    purchasable: z.boolean(),
    total: z.number(),
    sell: z.number(),
  }),
  tags: z.array(z.string()).default([]),
  maps: z.record(z.string(), z.boolean()).default({}),
  stats: z.record(z.string(), z.number()).default({}),
  image: RawImage,
  hideFromAll: z.boolean().optional(),
  inStore: z.boolean().optional(),
  consumed: z.boolean().optional(),
  consumeOnFull: z.boolean().optional(),
  requiredChampion: z.string().optional(),
  requiredAlly: z.string().optional(),
});
export type RawItem = z.infer<typeof RawItem>;
export const RawItemFile = z.object({ data: z.record(z.string(), RawItem) });

export const RawChampion = z.object({
  id: z.string(),
  key: z.string(),
  name: z.string(),
  title: z.string(),
  tags: z.array(z.string()),
  partype: z.string().default(''),
  info: z.object({
    attack: z.number(),
    defense: z.number(),
    magic: z.number(),
    difficulty: z.number(),
  }),
  image: RawImage,
});
export const RawChampionFile = z.object({ data: z.record(z.string(), RawChampion) });

const RawRune = z.object({
  id: z.number(),
  key: z.string(),
  icon: z.string(),
  name: z.string(),
  shortDesc: z.string().default(''),
});
export const RawRuneTree = z.object({
  id: z.number(),
  key: z.string(),
  icon: z.string(),
  name: z.string(),
  slots: z.array(z.object({ runes: z.array(RawRune) })),
});
export const RawRunesFile = z.array(RawRuneTree);

export const RawSpell = z.object({
  id: z.string(),
  key: z.string(),
  name: z.string(),
  description: z.string().default(''),
  cooldownBurn: z.string().default('0'),
  modes: z.array(z.string()).default([]),
  image: RawImage,
});
export const RawSpellFile = z.object({ data: z.record(z.string(), RawSpell) });
