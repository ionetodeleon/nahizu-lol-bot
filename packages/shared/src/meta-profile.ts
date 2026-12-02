import { z } from 'zod';

/**
 * Perfiles de la meta. Las builds por defecto son un **estándar** como el de u.gg / op.gg / MetaSRC (Esmeralda+ o lo configurado, varias regiones, máxima muestra);
 * el perfil de **alto elo** es una vista aparte: Master+ de las regiones configuradas (por defecto la2, na1 y kr). Se guardan, se publican y se muestran por separado.
 */
export const MetaProfile = z.enum(['standard', 'high_elo']);
export type MetaProfile = z.infer<typeof MetaProfile>;
export const META_PROFILES: readonly MetaProfile[] = ['standard', 'high_elo'];

/** Los dos únicos nombres que ve el usuario: "Builds (estándar)" y "Alto elo". */
export const PROFILE_NAME: Record<MetaProfile, string> = {
  standard: 'Builds (estándar)',
  high_elo: 'Alto elo',
};

/** Ligas de la escalera, de menor a mayor. */
export const TIERS = [
  'IRON',
  'BRONZE',
  'SILVER',
  'GOLD',
  'PLATINUM',
  'EMERALD',
  'DIAMOND',
  'MASTER',
  'GRANDMASTER',
  'CHALLENGER',
] as const;
export type Tier = (typeof TIERS)[number];

export const TIER_NAME_ES: Record<Tier, string> = {
  IRON: 'Hierro',
  BRONZE: 'Bronce',
  SILVER: 'Plata',
  GOLD: 'Oro',
  PLATINUM: 'Platino',
  EMERALD: 'Esmeralda',
  DIAMOND: 'Diamante',
  MASTER: 'Maestro',
  GRANDMASTER: 'Gran Maestro',
  CHALLENGER: 'Retador',
};

/** Ligas por debajo de Maestro: tienen divisiones (IV a I) y se piden con `entries/{queue}/{tier}/{division}`. */
export const DIVISIONS = ['IV', 'III', 'II', 'I'] as const;
export const isApex = (tier: string): boolean =>
  ['MASTER', 'GRANDMASTER', 'CHALLENGER'].includes(tier.toUpperCase());

export const tierRank = (tier: string): number => TIERS.indexOf(tier.toUpperCase() as Tier);

/** Ligas desde `min` hacia arriba (incluida). */
export const tiersFrom = (min: Tier): Tier[] => TIERS.filter((t) => tierRank(t) >= tierRank(min));

/** "Builds (estándar) · Esmeralda+" / "Alto elo · Maestro+ (la2, na1, kr)". */
export function profileLabel(
  profile: MetaProfile,
  minTier: Tier,
  platforms?: readonly string[],
): string {
  const where = profile === 'high_elo' && platforms?.length ? ` (${platforms.join(', ')})` : '';
  return `${PROFILE_NAME[profile]} · ${TIER_NAME_ES[minTier]}+${where}`;
}
