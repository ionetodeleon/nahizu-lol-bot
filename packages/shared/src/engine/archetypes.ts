import { z } from 'zod';
import type { Champion } from '../ddragon';
import raw from './archetypes.json';

export const ArchetypeTemplate = z.object({
  etiqueta: z.string(),
  rol: z.enum(['ad', 'ap', 'tank', 'support']),
  /** `anti`: solo ítems defensivos con una función concreta contra la composición; `completo`: cualquier ítem coherente con el rol. */
  situacionales: z.enum(['anti', 'completo']),
  iniciales: z.array(z.number().int()).min(1),
  /** 3 pools (primer, segundo y tercer ítem core), cada uno en orden de preferencia. */
  core: z.array(z.array(z.number().int()).min(1)).length(3),
  botas: z.array(z.number().int()).min(1),
  /** Ítems que, además del core, puede recomendar como situacionales cuando no hay meta del campeón. */
  situacionalesExtra: z.array(z.number().int()).default([]),
});
export type ArchetypeTemplate = z.infer<typeof ArchetypeTemplate>;

export const ArchetypeFile = z.object({
  version: z.number(),
  overrides: z.record(z.string(), z.string()),
  /** Botas (id) que solo se ofrecen como cambio situacional, con su condición. */
  botasSituacionales: z.record(z.string(), z.enum(['cc_alto', 'autoataques_ad'])).default({}),
  /** Ítems que solo valen cuando se cumple su condición (nunca en el core de una plantilla). */
  condicionales: z
    .record(z.string(), z.enum(['armadura', 'curacion', 'escudos', 'resistencia_magica']))
    .default({}),
  archetypes: z.record(z.string(), ArchetypeTemplate),
});
export type ArchetypeFile = z.infer<typeof ArchetypeFile>;

/** Plantillas editables (`archetypes.json`), validadas al cargar. */
export const ARCHETYPES: ArchetypeFile = ArchetypeFile.parse(raw);

export type ArchetypeId = keyof typeof ARCHETYPES.archetypes & string;

/** Todos los ids que mencionan las plantillas (para validarlos contra Data Dragon). */
export function templateItemIds(file: ArchetypeFile = ARCHETYPES): number[] {
  const ids = new Set<number>();
  for (const a of Object.values(file.archetypes)) {
    a.iniciales.forEach((i) => ids.add(i));
    a.botas.forEach((i) => ids.add(i));
    a.core.flat().forEach((i) => ids.add(i));
    a.situacionalesExtra.forEach((i) => ids.add(i));
  }
  for (const k of Object.keys(file.condicionales)) ids.add(Number(k));
  return [...ids].sort((a, b) => a - b);
}

/**
 * Arquetipo del campeón: primero la lista de excepciones (`overrides`); si no, por clase y daño de Data Dragon.
 * Marksman → ADC crítico; asesinos y luchadores con "Assassin" → asesino AD/AP según su daño; Tank → tanque; Support → encantador;
 * magos → ráfaga; luchadores con daño mágico dominante → mago de batalla; resto → bruiser.
 */
export function archetypeOf(
  champion: Champion | undefined,
  file: ArchetypeFile = ARCHETYPES,
): string {
  if (!champion) return 'bruiser';
  const forced = file.overrides[champion.id];
  if (forced && file.archetypes[forced]) return forced;
  const { attack, magic } = champion.info;
  const tags = champion.tags;
  const primary = tags[0];
  if (primary === 'Marksman') return 'adc_crit';
  if (primary === 'Support') return 'enchanter';
  if (primary === 'Tank') return 'tank';
  if (primary === 'Assassin' || tags.includes('Assassin'))
    return magic > attack ? 'assassin_ap' : 'assassin_ad';
  if (primary === 'Mage') return 'mage_burst';
  if (primary === 'Fighter') return magic >= attack + 2 ? 'mage_battle' : 'bruiser';
  return 'bruiser';
}

export interface CoreComparison {
  archetype: string;
  /** Por cada ítem del core de la meta: ¿está en el pool de la plantilla para ese puesto (o en otro puesto)? */
  slots: Array<{ metaId: number; inSlotPool: boolean; inAnyPool: boolean; templatePool: number[] }>;
  /** Cuántos de los ítems de la meta coinciden con el pool de su mismo puesto. */
  matches: number;
}

/**
 * Compara el core real de la meta con la plantilla del arquetipo del campeón. Sirve para ajustar `archetypes.json` con datos:
 * si un campeón casi nunca coincide, su arquetipo está mal asignado o la plantilla está desactualizada.
 */
export function compareCore(
  champion: Champion | undefined,
  metaIds: readonly number[],
  file: ArchetypeFile = ARCHETYPES,
): CoreComparison {
  const archetype = archetypeOf(champion, file);
  const tpl = file.archetypes[archetype] ?? file.archetypes.bruiser!;
  const all = new Set(tpl.core.flat());
  const slots = metaIds.slice(0, 3).map((metaId, k) => ({
    metaId,
    inSlotPool: (tpl.core[k] ?? []).includes(metaId),
    inAnyPool: all.has(metaId),
    templatePool: tpl.core[k] ?? [],
  }));
  return { archetype, slots, matches: slots.filter((x) => x.inSlotPool).length };
}
