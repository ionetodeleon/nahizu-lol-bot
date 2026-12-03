/** Saca de un texto lo que identifica a una persona antes de que salga de la PC (logs que acompañan a un reporte). */
export function scrub(text: string): string {
  return text
    .replace(/\b[\w .'-]{3,16}#[A-Za-z0-9]{3,5}\b/g, '[riot-id]')
    .replace(/\b[A-Za-z0-9_-]{70,90}\b/g, '[puuid]')
    .replace(/\bnzs_[\w-]+/g, '[token]')
    .replace(/NAHIZU-[A-Z0-9]{4}-[A-Z0-9]{4}/g, '[codigo]')
    .replace(/RGAPI-[\w-]+/g, '[key]')
    .replace(/gsk_[\w-]+/g, '[key]')
    .replace(/[A-Za-z]:\\Users\\[^\\\s"]+/g, 'C:\\Users\\[usuario]')
    .replace(/\/(?:home|Users)\/[^/\s"]+/g, '/[usuario]');
}
