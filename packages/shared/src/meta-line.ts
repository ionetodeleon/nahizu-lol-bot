import { count } from './plural';
/** Línea de «Acerca de» con la meta en uso: «Meta: parche 15.9 · 12.480 partidas · actualizada hace 3 h». */

export interface MetaSummaryInfo {
  patch: string;
  matches: number;
  /** ISO de cuándo se generó la meta publicada; null si es solo local. */
  generatedAt: string | null;
}

/** «hace 5 min», «hace 3 h», «hace 2 días» (nunca negativo). */
export function agoEs(iso: string, now = Date.now()): string {
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return 'hace un tiempo';
  const min = Math.max(0, Math.floor((now - t) / 60_000));
  if (min < 1) return 'hace un momento';
  if (min < 60) return `hace ${min} min`;
  const h = Math.floor(min / 60);
  if (h < 48) return `hace ${h} h`;
  return `hace ${count(Math.floor(h / 24), 'día', 'días')}`;
}

export function metaLine(s: MetaSummaryInfo | null, now = Date.now()): string {
  if (!s) return 'Meta: todavía no hay datos (buscá la meta en Configuración).';
  const n = String(s.matches).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  const when = s.generatedAt ? `actualizada ${agoEs(s.generatedAt, now)}` : 'datos de esta PC';
  return `Meta: parche ${s.patch} · ${count(s.matches, 'partida', 'partidas', n)} · ${when}`;
}
