import { normalizeItemId } from '@lolcoach/shared';
import type { DdragonMaps } from './useDdragon';

export const mmss = (s: number) =>
  `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

export const num = (n: number) => Math.round(n).toLocaleString('es-AR');

/** Decimales en español: `dec(3.14159, 1)` → «3,1»; `dec(1234.5, 1)` → «1.234,5». */
export const dec = (n: number, digits = 1) =>
  n.toLocaleString('es-AR', { minimumFractionDigits: digits, maximumFractionDigits: digits });

/** Porcentaje en español con espacio antes del %: `pct(0.4962)` → «49,6 %» (de una fracción 0–1). Con `digits = 0`: «50 %». */
export const pct = (fraction: number, digits = 1) => `${dec(fraction * 100, digits)} %`;

/** Nombre del ítem; si Data Dragon no lo conoce no se muestra el número: «Cargando…» (catálogo vacío) o «Ítem nuevo». */
export const itemName = (maps: DdragonMaps, id: number): string =>
  maps.items.get(normalizeItemId(id))?.name ?? (maps.items.size === 0 ? 'Cargando…' : 'Ítem nuevo');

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

/**
 * Nombres de Data Dragon que NUNCA muestran un número. Con el catálogo todavía vacío (cargando, con reintentos) dicen «Cargando…»;
 * con el catálogo cargado y el id desconocido (un campeón más nuevo que el catálogo) dicen «Campeón nuevo».
 */
export function championName(maps: DdragonMaps, id: number): string {
  const c = maps.champions.get(id);
  if (c) return c.name;
  return maps.champions.size === 0 ? 'Cargando…' : 'Campeón nuevo';
}
export function spellName(maps: DdragonMaps, id: number): string {
  return maps.spells.get(id)?.name ?? (maps.spells.size === 0 ? 'Cargando…' : 'Hechizo');
}
export function runeName(maps: DdragonMaps, id: number): string {
  return maps.runes.get(id)?.name ?? (maps.runes.size === 0 ? 'Cargando…' : 'Runa');
}
export function treeName(maps: DdragonMaps, id: number): string {
  return maps.trees.get(id)?.name ?? (maps.trees.size === 0 ? 'Cargando…' : 'Árbol de runas');
}
