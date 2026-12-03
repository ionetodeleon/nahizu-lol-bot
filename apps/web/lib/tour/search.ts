import { CHAPTERS, type TourStep } from './chapters';

export interface HelpHit {
  chapterId: string;
  chapterTitle: string;
  step: TourStep;
  score: number;
}

const norm = (s: string): string =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9ñ ]/g, ' ');

const STOP = new Set([
  'como',
  'que',
  'el',
  'la',
  'los',
  'las',
  'un',
  'una',
  'de',
  'del',
  'en',
  'y',
  'o',
  'a',
  'al',
  'es',
  'se',
  'me',
  'mi',
  'puedo',
  'hago',
  'hacer',
  'uso',
  'usar',
  'para',
  'por',
  'con',
  'lo',
  'le',
  'donde',
  'cual',
  'cuando',
  'esta',
  'este',
]);

/** Singular/plural y terminaciones comunes («runas» ≈ «runa», «importo» ≈ «importar»): se compara por raíz. */
const stem = (w: string): string => (w.length > 5 ? w.slice(0, 5) : w.replace(/s$/, ''));

/** Busca en los pasos del tour: «¿cómo importo runas?» → «Importar todo» y «Runas, hechizos e ítems». */
export function searchHelp(query: string, limit = 6): HelpHit[] {
  const words = norm(query)
    .split(/\s+/)
    .filter((w) => w.length > 1 && !STOP.has(w))
    .map(stem);
  if (words.length === 0) return [];
  const hits: HelpHit[] = [];
  for (const ch of CHAPTERS) {
    for (const step of ch.steps) {
      const title = norm(step.title);
      const hay = norm(`${step.title} ${step.text} ${step.keywords ?? ''} ${ch.title}`);
      let score = 0;
      for (const w of words) {
        if (title.split(/\s+/).some((t) => stem(t) === w)) score += 4;
        else if (hay.split(/\s+/).some((t) => stem(t) === w)) score += 2;
        else if (hay.includes(w)) score += 1;
      }
      if (score > 0) hits.push({ chapterId: ch.id, chapterTitle: ch.title, step, score });
    }
  }
  return hits.sort((a, b) => b.score - a.score).slice(0, limit);
}
