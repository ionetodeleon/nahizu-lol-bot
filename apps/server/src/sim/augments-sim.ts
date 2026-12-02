import type { AugmentInfo } from '@lolcoach/shared';

/**
 * Aumentos DE PRUEBA del simulador (ids y nombres inventados, solo para ver la pantalla sin internet).
 * Los reales salen del catálogo de CommunityDragon (`augments/catalog.ts`); estos no tienen que coincidir con el juego.
 */
export const SIM_AUGMENTS: AugmentInfo[] = [
  ['Mente de colmena', 'gold'],
  ['Ráfaga de éter', 'silver'],
  ['Última palabra', 'prismatic'],
  ['Escudo fantasma', 'silver'],
  ['Sed de sangre', 'gold'],
  ['Pasos veloces', 'silver'],
  ['Tormenta de acero', 'prismatic'],
  ['Corazón de piedra', 'gold'],
  ['Segunda oportunidad', 'gold'],
  ['Maestro del oro', 'silver'],
  ['Cazador de campeones', 'prismatic'],
  ['Barrera arcana', 'silver'],
  ['Furia de batalla', 'gold'],
  ['Visión de águila', 'silver'],
  ['Llamarada final', 'prismatic'],
  ['Hechizo doble', 'gold'],
].map(([name, rarity], i) => ({
  id: 9001 + i,
  name: name as string,
  description: `Aumento de prueba (${name}).`,
  rarity: rarity as 'silver' | 'gold' | 'prismatic',
}));
