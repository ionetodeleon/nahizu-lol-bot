/**
 * Fuentes de imágenes (un solo lugar). Data Dragon trae campeones, ítems y hechizos CON versión en la ruta, y las runas y los splash SIN
 * versión (`cdn/img/...`). Los fragmentos de estadísticas y los aumentos NO están en Data Dragon: salen de Community Dragon.
 */
export const DDRAGON_CDN = 'https://ddragon.leagueoflegends.com/cdn';
export const CDRAGON_RAW = 'https://raw.communitydragon.org/latest';
const CDRAGON_PERKS = `${CDRAGON_RAW}/plugins/rcp-be-lol-game-data/global/default/v1/perk-images`;

/** Fragmentos de estadísticas (ids de la LCU): nombre en es_MX y ícono de Community Dragon. */
export const STAT_SHARDS: Readonly<Record<number, { name: string; icon: string }>> = {
  5001: { name: 'Vida escalable', icon: `${CDRAGON_PERKS}/statmods/statmodshealthscalingicon.png` },
  5002: { name: 'Armadura', icon: `${CDRAGON_PERKS}/statmods/statmodsarmoricon.png` },
  5003: { name: 'Resistencia mágica', icon: `${CDRAGON_PERKS}/statmods/statmodsmagicresicon.png` },
  5005: {
    name: 'Velocidad de ataque',
    icon: `${CDRAGON_PERKS}/statmods/statmodsattackspeedicon.png`,
  },
  5007: {
    name: 'Aceleración de habilidades',
    icon: `${CDRAGON_PERKS}/statmods/statmodscdrscalingicon.png`,
  },
  5008: {
    name: 'Fuerza adaptable',
    icon: `${CDRAGON_PERKS}/statmods/statmodsadaptiveforceicon.png`,
  },
  5010: {
    name: 'Velocidad de movimiento',
    icon: `${CDRAGON_PERKS}/statmods/statmodsmovementspeedicon.png`,
  },
  5011: { name: 'Vida', icon: `${CDRAGON_PERKS}/statmods/statmodshealthplusicon.png` },
  5013: {
    name: 'Tenacidad y resistencia a ralentizaciones',
    icon: `${CDRAGON_PERKS}/statmods/statmodstenacityicon.png`,
  },
};

/** Ícono de un aumento: la ruta que trae Community Dragon (`assets/ux/...`) va en minúsculas bajo `/game/`. */
export function augmentIconUrl(path: string | undefined | null): string | undefined {
  if (!path || typeof path !== 'string') return undefined;
  if (/^https?:\/\//.test(path)) return path;
  return `${CDRAGON_RAW}/game/${path.replace(/^\/+/, '').toLowerCase()}`;
}

/** Splash de un campeón por su nombre interno (`Aatrox`, `MonkeyKing`); el id numérico NO funciona (403). */
export const splashImageUrl = (championKey: string): string =>
  `${DDRAGON_CDN}/img/champion/splash/${championKey}_0.jpg`;
