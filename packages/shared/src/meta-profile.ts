import { z } from 'zod';

/**
 * Perfiles de la meta. Las builds por defecto son un **estándar** como el de u.gg / op.gg / MetaSRC (Esmeralda+ o lo configurado, varias regiones, máxima muestra);
 * el perfil de **alto elo** es una vista aparte: Master+ de las regiones configuradas (por defecto la2, na1 y kr). Se guardan, se publican y se muestran por separado.
 */
export const MetaProfile = z.enum([
  'standard',
  'high_elo',
  'aram',
  'mayhem',
  'urf',
  'arena',
  'personal',
]);
export type MetaProfile = z.infer<typeof MetaProfile>;

/** Los dos perfiles de la Grieta (los que el usuario puede alternar). */
export const SrProfile = z.enum(['standard', 'high_elo']);
export type SrProfile = z.infer<typeof SrProfile>;
export const SR_PROFILES: readonly SrProfile[] = ['standard', 'high_elo'];

/**
 * Perfiles por MODO de juego: sin rango ni posiciones. Cada uno se recolecta, se guarda, se publica y se baja como su propio perfil, con su `n`.
 * `arena` se recolecta para sus aumentos, ítems y dúos: no tiene build de la Grieta ni tier list de campeones (ver `AUGMENT_PROFILES`).
 */
export const MODE_PROFILES = ['aram', 'mayhem', 'urf', 'arena'] as const;
export type ModeProfile = (typeof MODE_PROFILES)[number];
export const isModeProfile = (p: string): p is ModeProfile =>
  (MODE_PROFILES as readonly string[]).includes(p);

/**
 * `personal` = TUS partidas (build personal): vive en la misma base pero NUNCA se recolecta de otros, se publica ni se descarga: no está en `META_PROFILES`.
 */
export const PERSONAL_PROFILE = 'personal' as const;

/** Todos los perfiles que se recolectan, publican y descargan. */
export const META_PROFILES: readonly MetaProfile[] = ['standard', 'high_elo', ...MODE_PROFILES];

/** En los modos sin posición todas las filas van bajo este "rol". */
export const MODE_ROLE = 'ALL';

/** Colas de Riot de cada modo (`queueId`). ARAM = 450; ARAM Caos = 2400; URF = 900 (ARURF), 1900 (URF a elección) y 1010 (URF nevado). */
export const MODE_QUEUES: Readonly<Record<ModeProfile, readonly number[]>> = {
  aram: [450],
  mayhem: [2400],
  urf: [900, 1900, 1010],
  arena: [1700, 1710, 1740],
};

/** Colas que NO se recolectan aunque su `gameMode` sea de un modo con meta (Clash: 700, 720 y 740/741). */
export const EXCLUDED_QUEUES: readonly number[] = [700, 720, 740, 741];

/** Modos con aumentos: ARAM Caos y Arena (`gameMode` de la Live API → perfil donde se guardan sus aumentos). */
export const AUGMENT_PROFILES = ['mayhem', 'arena'] as const;
export type AugmentProfile = (typeof AUGMENT_PROFILES)[number];
export function augmentProfileForMode(gameMode: string): AugmentProfile | null {
  switch (gameMode.toUpperCase()) {
    case 'KIWI':
      return 'mayhem';
    case 'CHERRY':
      return 'arena';
    default:
      return null;
  }
}

export function profileForQueue(queueId: number): ModeProfile | null {
  for (const p of MODE_PROFILES) if (p !== 'arena' && MODE_QUEUES[p].includes(queueId)) return p;
  return null;
}

/** `gameMode` de la Live API → perfil del modo (ARAM, KIWI = ARAM Caos, URF/ARURF). `null` = Grieta u otro modo sin meta propia. */
export function profileForLiveMode(gameMode: string): ModeProfile | null {
  switch (gameMode.toUpperCase()) {
    case 'ARAM':
      return 'aram';
    case 'KIWI':
      return 'mayhem';
    case 'URF':
    case 'ARURF':
      return 'urf';
    default:
      return null;
  }
}

/** Los dos únicos nombres que ve el usuario: "Builds (estándar)" y "Alto elo". */
export const PROFILE_NAME: Record<MetaProfile, string> = {
  standard: 'Builds (estándar)',
  high_elo: 'Alto elo',
  aram: 'ARAM',
  mayhem: 'ARAM Caos',
  urf: 'URF',
  arena: 'Arena',
  personal: 'Tus partidas',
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
  if (isModeProfile(profile)) return PROFILE_NAME[profile]; // los modos no tienen filtro de liga
  const where = profile === 'high_elo' && platforms?.length ? ` (${platforms.join(', ')})` : '';
  return `${PROFILE_NAME[profile]} · ${TIER_NAME_ES[minTier]}+${where}`;
}
