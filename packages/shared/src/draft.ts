import { z } from 'zod';
import type { Champion } from './ddragon';
import { championRole } from './engine/candidates';
import { count } from './plural';

/** Sugerencia de ban o pick con su motivo medible. Nunca se hace hover, ban ni pick automático: solo se sugiere. */
export const DraftSuggestion = z.object({
  championId: z.number().int(),
  championName: z.string(),
  score: z.number(),
  /** Una línea: «Buen counter de Yasuo · 54 % n=812». */
  line: z.string(),
  /** El motivo desglosado (para el tooltip). */
  parts: z.array(z.object({ label: z.string(), value: z.number() })),
  inPool: z.boolean(),
  /** Winrate y partidas de la meta del rol. */
  winrate: z.number().nullable(),
  games: z.number().int(),
});
export type DraftSuggestion = z.infer<typeof DraftSuggestion>;

export const DraftAdvice = z.object({
  phase: z.enum(['ban', 'pick', 'locked']),
  role: z.string(),
  bans: z.array(DraftSuggestion),
  picks: z.array(DraftSuggestion),
  /** Campeones de tu pool sin muestra mínima en la meta del rol: se muestran aparte («sin datos»), nunca entre los mejores picks ni con puntaje. */
  noData: z.array(DraftSuggestion).default([]),
  /** Aviso cuando faltan datos (sin meta del rol, sin pool). */
  notes: z.array(z.string()),
});
export type DraftAdvice = z.infer<typeof DraftAdvice>;

export interface Rate {
  games: number;
  wins: number;
}
export interface PoolEntry {
  games: number;
  wins: number;
  /** Puntos de maestría (0 si no se conocen). */
  mastery: number;
}

export interface DraftInput {
  role: string;
  phase: DraftAdvice['phase'];
  /** Campeones de la meta del rol con su winrate base. */
  candidates: ReadonlyArray<{ championId: number; games: number; wins: number }>;
  matchup: (championId: number, opponentId: number) => Rate | null;
  synergy: (championId: number, partnerId: number) => Rate | null;
  pool: ReadonlyMap<number, PoolEntry>;
  /** Campeones ya elegidos por mi equipo (sin mí) y por el rival (visibles), y los baneados. */
  allies: readonly number[];
  enemies: readonly number[];
  banned: readonly number[];
  laneOpponent: number | null;
  /** Compañero de dúo ya elegido (soporte si juego ADC, mid si juego jungla…). */
  partner: number | null;
  champion: (id: number) => Champion | undefined;
  minSample: number;
}

const pct = (r: number) => `${Math.round(r * 100)} %`;
const wr = (r: Rate) => (r.games > 0 ? r.wins / r.games : 0.5);
/** Peso por muestra: con menos de `min` partidas el dato cuenta proporcionalmente; con menos de 10, nada. */
const weight = (n: number, min: number) => (n < 10 ? 0 : Math.min(1, n / Math.max(min, 1)));

/**
 * Puntaje de un pick (suma de términos, todos en «puntos de winrate»): fuerza en el parche ((wr − 50 %) × 100), emparejamiento con el rival de
 * línea (× muestra), sinergia con el compañero de dúo (la mitad), aporte a la composición (daño AD/AP que falta, línea del frente) y tu pool
 * (+4 si ya ganás con él, +2 si lo jugás). Cada término se muestra: nada es una caja negra.
 */
export function scorePick(id: number, input: DraftInput, base: Rate) {
  const parts: Array<{ label: string; value: number }> = [];
  const add = (label: string, value: number) => {
    if (Math.abs(value) >= 0.05) parts.push({ label, value: Math.round(value * 10) / 10 });
  };
  const strength = base.games >= 10 ? (wr(base) - 0.5) * 100 : 0;
  add(`Fuerza en el parche (${pct(wr(base))}, n=${base.games})`, strength);

  let lineText = '';
  if (input.laneOpponent) {
    const m = input.matchup(id, input.laneOpponent);
    if (m) {
      const v = (wr(m) - 0.5) * 100 * weight(m.games, input.minSample);
      const opp = input.champion(input.laneOpponent)?.name ?? 'el rival';
      add(`Contra ${opp} (${pct(wr(m))}, n=${m.games})`, v);
      if (v >= 1.5) lineText = `Buen counter de ${opp} · ${pct(wr(m))} n=${m.games}`;
      else if (v <= -1.5) lineText = `Le cuesta contra ${opp} · ${pct(wr(m))} n=${m.games}`;
    }
  }
  if (input.partner) {
    const s = input.synergy(id, input.partner);
    if (s) {
      const v = (wr(s) - 0.5) * 100 * 0.5 * weight(s.games, input.minSample);
      const p = input.champion(input.partner)?.name ?? 'tu dúo';
      add(`Con ${p} (${pct(wr(s))}, n=${s.games})`, v);
      if (!lineText && v >= 1) lineText = `Buena sinergia con ${p} · ${pct(wr(s))} n=${s.games}`;
    }
  }

  // Composición: ¿le falta daño de un tipo o línea del frente?
  const mates = input.allies.map((a) => input.champion(a)).filter((c): c is Champion => !!c);
  const kinds = mates.map((c) => championRole(c));
  const mine = championRole(input.champion(id));
  const hasAd = kinds.includes('ad');
  const hasAp = kinds.includes('ap');
  const hasTank = kinds.includes('tank');
  let comp = 0;
  let compText = '';
  const setComp = (v: number, text: string) => {
    comp = v;
    compText = text;
  };
  if (mates.length >= 2) {
    if (mine === 'ap' && !hasAp) setComp(3, 'Le da daño mágico a tu equipo');
    else if (mine === 'ad' && !hasAd) setComp(3, 'Le da daño físico a tu equipo');
    else if (mine === 'tank' && !hasTank) setComp(3, 'Le da línea del frente a tu equipo');
    else if (mine === 'ap' && kinds.filter((k) => k === 'ap').length >= 2)
      setComp(-2, 'Tu equipo ya tiene mucho daño mágico');
    else if (mine === 'ad' && kinds.filter((k) => k === 'ad').length >= 3)
      setComp(-2, 'Tu equipo ya tiene mucho daño físico');
  }
  add('Composición del equipo', comp);
  if (!lineText && compText) lineText = compText;

  const p = input.pool.get(id);
  let poolV = 0;
  if (p && p.games >= 3) poolV = p.wins / p.games >= 0.5 ? 4 : 2;
  else if (p && p.mastery >= 20_000) poolV = 2;
  add('Tu pool', poolV);
  if (!lineText && p) lineText = `Lo jugás: ${p.wins}/${count(p.games, 'victoria', 'victorias')}`;
  if (!lineText) lineText = `${pct(wr(base))} de victorias en la meta (n=${base.games})`;

  return { score: parts.reduce((a, x) => a + x.value, 0), parts, line: lineText };
}

/**
 * Coach de draft: top de picks (5 de tu pool y hasta 2 fuera, marcados) y top 3 de bans. Los bans combinan la fuerza de la meta en tu rol con lo
 * que más te cuesta (campeones contra los que tus campeones del pool tienen un emparejamiento flojo).
 */
export function draftAdvice(input: DraftInput): DraftAdvice {
  const notes: string[] = [];
  const name = (id: number) => input.champion(id)?.name ?? String(id);
  const taken = new Set([...input.allies, ...input.enemies, ...input.banned]);
  const usable = input.candidates.filter((c) => c.games >= 10 && !taken.has(c.championId));
  if (input.candidates.length === 0)
    notes.push('Todavía no hay datos de la meta para este rol: solo veo tu pool.');
  if (input.pool.size === 0) notes.push('Todavía no conozco tu pool de campeones.');

  const scored: DraftSuggestion[] = usable.map((c) => {
    const s = scorePick(c.championId, input, c);
    return {
      championId: c.championId,
      championName: name(c.championId),
      score: Math.round(s.score * 10) / 10,
      line: s.line,
      parts: s.parts,
      inPool:
        (input.pool.get(c.championId)?.games ?? 0) >= 1 ||
        (input.pool.get(c.championId)?.mastery ?? 0) >= 20_000,
      winrate: Math.round(wr(c) * 1000) / 1000,
      games: c.games,
    };
  });
  // Pool conocido pero sin muestra mínima en la meta del rol: NO entra a los mejores picks (con 0 partidas no hay nada que puntuar); va aparte.
  const noData: DraftSuggestion[] = [];
  for (const [id, p] of input.pool)
    if (
      !taken.has(id) &&
      !scored.some((s) => s.championId === id) &&
      p.games >= 3 &&
      input.champion(id)
    )
      noData.push({
        championId: id,
        championName: name(id),
        score: 0,
        line: `Lo jugás: ${p.wins}/${count(p.games, 'victoria', 'victorias')} · sin datos de la meta en este rol`,
        parts: [],
        inPool: true,
        winrate: null,
        games: 0,
      });
  noData.sort((a, b) => a.championName.localeCompare(b.championName));
  scored.sort((a, b) => b.score - a.score || b.games - a.games);
  const inPool = scored.filter((s) => s.inPool).slice(0, 5);
  const outside = scored.filter((s) => !s.inPool).slice(0, inPool.length > 0 ? 2 : 5);
  const picks = [
    ...inPool,
    ...outside.map((s) =>
      input.pool.size > 0 ? { ...s, line: `Fuera de tu pool · ${s.line}` } : s,
    ),
  ];

  // Bans: fuertes en mi rol + los que más le cuestan a mi pool.
  const mine = [...input.pool.entries()]
    .filter(([, p]) => p.games >= 3)
    .sort((a, b) => b[1].games - a[1].games)
    .slice(0, 3)
    .map(([id]) => id);
  const bans = input.candidates
    .filter(
      (c) =>
        c.games >= 30 &&
        !input.banned.includes(c.championId) &&
        !input.allies.includes(c.championId),
    )
    .map((c) => {
      const strength = (wr(c) - 0.5) * 100;
      let hard = 0;
      let hardText = '';
      for (const m of mine) {
        const r = input.matchup(m, c.championId);
        if (r && r.games >= 10 && wr(r) < 0.47) {
          hard += (0.5 - wr(r)) * 100 * weight(r.games, input.minSample);
          hardText ||= `le cuesta a ${name(m)} (${pct(wr(r))} n=${r.games})`;
        }
      }
      const parts = [
        {
          label: `Fuerza en el parche (${pct(wr(c))}, n=${c.games})`,
          value: Math.round(strength * 10) / 10,
        },
        ...(hard > 0 ? [{ label: 'Te cuesta', value: Math.round(hard * 10) / 10 }] : []),
      ];
      return {
        championId: c.championId,
        championName: name(c.championId),
        score: Math.round((strength + hard) * 10) / 10,
        line: hardText
          ? `Fuerte en tu rol (${pct(wr(c))}) y ${hardText}`
          : `Fuerte en tu rol: ${pct(wr(c))} de victorias (n=${c.games})`,
        parts,
        inPool: false,
        winrate: Math.round(wr(c) * 1000) / 1000,
        games: c.games,
      };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, 3);
  return { phase: input.phase, role: input.role, bans, picks, noData: noData.slice(0, 5), notes };
}
