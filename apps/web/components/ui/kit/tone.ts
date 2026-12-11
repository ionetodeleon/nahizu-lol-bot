/** Tonos con significado (ver globals.css): azul = mío/alto, rojo = rival/bajo, dorado = marca y recomendado, verde = ventaja. */
export type Tone = 'ally' | 'bad' | 'accent' | 'ok' | 'neutral';

export const TEXT: Record<Tone, string> = {
  ally: 'text-ally',
  bad: 'text-bad',
  accent: 'text-accent',
  ok: 'text-ok',
  neutral: 'text-ink',
};
export const BG: Record<Tone, string> = {
  ally: 'bg-ally',
  bad: 'bg-bad',
  accent: 'bg-accent',
  ok: 'bg-ok',
  neutral: 'bg-dim',
};
export const CHIP: Record<Tone, string> = {
  ally: 'border-ally/40 bg-ally/10 text-ally',
  bad: 'border-bad/40 bg-bad/10 text-bad',
  accent: 'border-accent/40 bg-accent/10 text-accent',
  ok: 'border-ok/40 bg-ok/10 text-ok',
  neutral: 'border-line bg-panel2 text-dim',
};

/** Winrate (0–1) → tono (igual en toda la app): ≥53 % azul, <48 % rojo, 48–53 % neutro. */
export const wrTone = (wr: number): Tone => (wr >= 0.53 ? 'ally' : wr < 0.48 ? 'bad' : 'neutral');

/** Color de la letra de tier: S+ y S dorado (marca), A azul, B neutro, C apagado. */
export const TIER_CLASS: Record<'S+' | 'S' | 'A' | 'B' | 'C', string> = {
  'S+': 'border-accent bg-accent/20 text-accent',
  S: 'border-accent/60 bg-accent/10 text-accent',
  A: 'border-ally/50 bg-ally/10 text-ally',
  B: 'border-line bg-panel2 text-ink',
  C: 'border-line bg-panel text-dim',
};
