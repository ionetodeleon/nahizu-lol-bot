/**
 * MetaSRC y U.GG: armado de las direcciones de la página de un campeón y rol. Solo se ABRE la página (en una ventana aparte de la app o en el
 * navegador); la app no lee su contenido.
 */
import { isTauri } from './tauri';

export type MetaSite = 'metasrc' | 'ugg';

export const META_SITES: Record<MetaSite, { label: string }> = {
  metasrc: { label: 'MetaSRC' },
  ugg: { label: 'U.GG' },
};

/** Nombres que los sitios escriben distinto al id de Data Dragon o al nombre en pantalla. */
const SLUG_OVERRIDE: Record<string, string> = {
  monkeyking: 'wukong',
  nunuwillump: 'nunu',
  nunuywillump: 'nunu',
  nunuandwillump: 'nunu',
  renataglasc: 'renata',
};

/**
 * Nombre de campeón para la dirección: minúsculas, sin tildes, espacios ni signos (Kai'Sa → kaisa, Lee Sin → leesin). Se prefiere el id de
 * Data Dragon (`Kaisa`, `MonkeyKing`); si no hay, sirve el nombre en pantalla («Nunu y Willump», «Renata Glasc»).
 */
export function championSlug(c: { id?: string | undefined; name: string }): string {
  const base = (c.id && c.id.trim() ? c.id : c.name)
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
  return SLUG_OVERRIDE[base] ?? base;
}

const ROLE: Record<string, { metasrc: string; ugg: string }> = {
  top: { metasrc: 'top', ugg: 'top' },
  jungle: { metasrc: 'jungle', ugg: 'jungle' },
  middle: { metasrc: 'mid', ugg: 'mid' },
  mid: { metasrc: 'mid', ugg: 'mid' },
  bottom: { metasrc: 'adc', ugg: 'adc' },
  adc: { metasrc: 'adc', ugg: 'adc' },
  utility: { metasrc: 'support', ugg: 'supp' },
  support: { metasrc: 'support', ugg: 'supp' },
  supp: { metasrc: 'support', ugg: 'supp' },
};

/** `https://www.metasrc.com/lol/build/<campeón>/<rol>` y `https://u.gg/lol/champions/<campeón>/build/<rol>` (sin rol, la página general del campeón). */
export function metaUrl(
  site: MetaSite,
  champ: { id?: string | undefined; name: string },
  position?: string | null,
): string {
  const slug = championSlug(champ);
  const role = position ? ROLE[position.trim().toLowerCase()]?.[site] : undefined;
  if (site === 'metasrc')
    return `https://www.metasrc.com/lol/build/${slug}${role ? `/${role}` : ''}`;
  return `https://u.gg/lol/champions/${slug}/build${role ? `/${role}` : ''}`;
}

const TOP_KEY = 'nahizu.metaOnTop';
export function readMetaOnTop(): boolean {
  try {
    return localStorage.getItem(TOP_KEY) === '1';
  } catch {
    return false;
  }
}
export async function saveMetaOnTop(on: boolean): Promise<void> {
  try {
    localStorage.setItem(TOP_KEY, on ? '1' : '0');
  } catch {
    /* sin almacenamiento */
  }
  if (!isTauri()) return;
  try {
    const { invoke } = await import('@tauri-apps/api/core');
    await invoke('set_meta_window_on_top', { enabled: on });
  } catch {
    /* la ventana todavía no existe */
  }
}

/** En la app de escritorio: la ventana de Tauri (una sola, se reutiliza). En el navegador: una pestaña nueva. */
export async function openMeta(url: string): Promise<void> {
  if (isTauri()) {
    try {
      const { invoke } = await import('@tauri-apps/api/core');
      await invoke('open_meta_window', { url, alwaysOnTop: readMetaOnTop() });
      return;
    } catch {
      /* si la ventana no se pudo abrir, se cae al navegador */
    }
  }
  window.open(url, '_blank', 'noopener,noreferrer');
}

/** Respaldo: la misma página en el navegador del sistema. */
export async function openMetaInBrowser(url: string): Promise<void> {
  if (isTauri()) {
    try {
      const { invoke } = await import('@tauri-apps/api/core');
      await invoke('open_meta_in_browser', { url });
      return;
    } catch {
      /* se prueba con window.open */
    }
  }
  window.open(url, '_blank', 'noopener,noreferrer');
}
