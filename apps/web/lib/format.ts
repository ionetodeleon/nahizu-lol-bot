import { normalizeItemId } from '@lolcoach/shared';
import type { DdragonMaps } from './useDdragon';

export const mmss = (s: number) =>
  `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

export const num = (n: number) => Math.round(n).toLocaleString('es-MX');

/** Nombre del ítem; si Data Dragon no lo conoce, "ítem desconocido (id)": nunca el número pelado. */
export const itemName = (maps: DdragonMaps, id: number): string =>
  maps.items.get(normalizeItemId(id))?.name ?? `ítem desconocido (${id})`;

export const POSITION_LABEL: Record<string, string> = {
  top: 'Superior',
  jungle: 'Jungla',
  middle: 'Central',
  bottom: 'Inferior',
  utility: 'Soporte',
};

/** Splash art de Data Dragon (no depende de la versión del parche). */
export const splashUrl = (championId: string) =>
  `https://ddragon.leagueoflegends.com/cdn/img/champion/splash/${championId}_0.jpg`;
