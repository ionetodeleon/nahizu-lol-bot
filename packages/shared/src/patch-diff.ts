import { z } from 'zod';

/** Un cambio del parche con las líneas que lo explican. */
export const PatchChange = z.object({
  kind: z.enum(['champion', 'item', 'rune']),
  /** Id numérico (campeón: `key`; ítem y runa: su id). */
  id: z.number().int(),
  name: z.string(),
  lines: z.array(z.string()),
  /** Afecta a tus campeones, a los ítems que más armás o a las runas que más usás. */
  mine: z.boolean().default(false),
});
export type PatchChange = z.infer<typeof PatchChange>;

export const PatchImpact = z.object({
  championId: z.number().int(),
  name: z.string(),
  from: z.number(),
  to: z.number(),
  games: z.number().int(),
});
export type PatchImpact = z.infer<typeof PatchImpact>;

export const PatchSummary = z.object({
  from: z.string(),
  to: z.string(),
  changes: z.array(PatchChange),
  /** Cuántos cambios te afectan. */
  mineCount: z.number().int(),
  /** Cambio real de winrate con la meta de los dos parches (solo con muestra en ambos). */
  impact: z.array(PatchImpact),
});
export type PatchSummary = z.infer<typeof PatchSummary>;

const CHAMPION_STAT: Record<string, string> = {
  hp: 'Vida base',
  hpperlevel: 'Vida por nivel',
  mp: 'Maná base',
  mpperlevel: 'Maná por nivel',
  movespeed: 'Velocidad de movimiento',
  armor: 'Armadura base',
  armorperlevel: 'Armadura por nivel',
  spellblock: 'Resistencia mágica base',
  spellblockperlevel: 'Resistencia mágica por nivel',
  attackrange: 'Alcance de ataque',
  hpregen: 'Regeneración de vida',
  hpregenperlevel: 'Regeneración de vida por nivel',
  mpregen: 'Regeneración de maná',
  mpregenperlevel: 'Regeneración de maná por nivel',
  crit: 'Probabilidad de crítico',
  critperlevel: 'Crítico por nivel',
  attackdamage: 'Daño de ataque base',
  attackdamageperlevel: 'Daño de ataque por nivel',
  attackspeed: 'Velocidad de ataque base',
  attackspeedperlevel: 'Velocidad de ataque por nivel',
};

const ITEM_STAT: Record<string, string> = {
  FlatPhysicalDamageMod: 'Daño de ataque',
  FlatMagicDamageMod: 'Poder de habilidad',
  FlatHPPoolMod: 'Vida',
  FlatMPPoolMod: 'Maná',
  FlatArmorMod: 'Armadura',
  FlatSpellBlockMod: 'Resistencia mágica',
  PercentAttackSpeedMod: 'Velocidad de ataque',
  FlatCritChanceMod: 'Probabilidad de crítico',
  FlatMovementSpeedMod: 'Velocidad de movimiento',
  PercentMovementSpeedMod: 'Velocidad de movimiento (%)',
  PercentLifeStealMod: 'Robo de vida',
  FlatHPRegenMod: 'Regeneración de vida',
};

const num = (n: number) => (Math.round(n * 1000) / 1000).toLocaleString('es-MX');
const strip = (s: string) =>
  s
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
const clip = (s: string, n = 140) => (s.length <= n ? s : `${s.slice(0, n - 1).trimEnd()}…`);

type Rec = Record<string, unknown>;
const asNum = (v: unknown): number | null =>
  typeof v === 'number' && Number.isFinite(v) ? v : null;

/** Diferencias de un mapa de números ("Vida base: 570 → 580"). */
function numberDiff(
  before: Rec | undefined,
  after: Rec | undefined,
  labels: Record<string, string>,
): string[] {
  const out: string[] = [];
  for (const key of new Set([...Object.keys(before ?? {}), ...Object.keys(after ?? {})])) {
    const a = asNum(before?.[key]);
    const b = asNum(after?.[key]);
    if (a === b) continue;
    const label = labels[key] ?? key;
    if (a === null) out.push(`${label}: nuevo (${num(b!)})`);
    else if (b === null) out.push(`${label}: se quitó (antes ${num(a)})`);
    else out.push(`${label}: ${num(a)} → ${num(b)}`);
  }
  return out;
}

/** Cambios de campeones entre dos `champion.json` (solo estadísticas base: las habilidades no vienen en ese archivo). */
export function diffChampions(before: Rec, after: Rec): Array<Omit<PatchChange, 'mine'>> {
  const out: Array<Omit<PatchChange, 'mine'>> = [];
  const dataA = (before.data ?? {}) as Record<string, Rec>;
  const dataB = (after.data ?? {}) as Record<string, Rec>;
  for (const [id, b] of Object.entries(dataB)) {
    const a = dataA[id];
    if (!a) {
      out.push({
        kind: 'champion',
        id: Number(b.key),
        name: String(b.name ?? id),
        lines: ['Campeón nuevo'],
      });
      continue;
    }
    const lines = numberDiff(a.stats as Rec, b.stats as Rec, CHAMPION_STAT);
    if (lines.length > 0)
      out.push({ kind: 'champion', id: Number(b.key), name: String(b.name ?? id), lines });
  }
  return out;
}

/** Cambios de ítems entre dos `item.json`: precio, estadísticas y descripción. */
export function diffItems(before: Rec, after: Rec): Array<Omit<PatchChange, 'mine'>> {
  const out: Array<Omit<PatchChange, 'mine'>> = [];
  const dataA = (before.data ?? {}) as Record<string, Rec>;
  const dataB = (after.data ?? {}) as Record<string, Rec>;
  for (const [id, b] of Object.entries(dataB)) {
    const a = dataA[id];
    const name = String(b.name ?? id);
    if (!a) {
      if ((b.gold as Rec | undefined)?.purchasable !== false)
        out.push({ kind: 'item', id: Number(id), name, lines: ['Ítem nuevo'] });
      continue;
    }
    const lines: string[] = [];
    const ga = asNum((a.gold as Rec | undefined)?.total);
    const gb = asNum((b.gold as Rec | undefined)?.total);
    if (ga !== null && gb !== null && ga !== gb) lines.push(`Precio: ${num(ga)} → ${num(gb)}`);
    lines.push(...numberDiff(a.stats as Rec, b.stats as Rec, ITEM_STAT));
    const da = strip(String(a.description ?? ''));
    const db = strip(String(b.description ?? ''));
    if (da !== db && lines.length === 0) lines.push(`La descripción cambió: «${clip(db)}»`);
    else if (da !== db) lines.push('La descripción también cambió');
    if (lines.length > 0) out.push({ kind: 'item', id: Number(id), name, lines });
  }
  return out;
}

function runesOf(file: unknown): Map<number, { name: string; text: string }> {
  const out = new Map<number, { name: string; text: string }>();
  if (!Array.isArray(file)) return out;
  for (const tree of file as Array<Rec>)
    for (const slot of (tree.slots ?? []) as Array<Rec>)
      for (const r of (slot.runes ?? []) as Array<Rec>)
        out.set(Number(r.id), {
          name: String(r.name ?? ''),
          text: strip(String(r.longDesc ?? r.shortDesc ?? '')),
        });
  return out;
}

/** Cambios de runas entre dos `runesReforged.json` (su descripción). */
export function diffRunes(before: unknown, after: unknown): Array<Omit<PatchChange, 'mine'>> {
  const a = runesOf(before);
  const out: Array<Omit<PatchChange, 'mine'>> = [];
  for (const [id, b] of runesOf(after)) {
    const old = a.get(id);
    if (old && old.text !== b.text)
      out.push({
        kind: 'rune',
        id,
        name: b.name,
        lines: [`La descripción cambió: «${clip(b.text)}»`],
      });
  }
  return out;
}

export interface Mine {
  championIds: ReadonlySet<number>;
  itemIds: ReadonlySet<number>;
  runeIds: ReadonlySet<number>;
}

/** Marca cuáles te afectan y los ordena: primero los tuyos, después el resto. */
export function personalize(
  changes: ReadonlyArray<Omit<PatchChange, 'mine'>>,
  mine: Mine,
): PatchChange[] {
  const flag = (c: Omit<PatchChange, 'mine'>): boolean =>
    c.kind === 'champion'
      ? mine.championIds.has(c.id)
      : c.kind === 'item'
        ? mine.itemIds.has(c.id)
        : mine.runeIds.has(c.id);
  return changes
    .map((c) => ({ ...c, mine: flag(c) }))
    .sort(
      (a, b) =>
        Number(b.mine) - Number(a.mine) ||
        a.kind.localeCompare(b.kind) ||
        a.name.localeCompare(b.name),
    );
}

/** Cambio real de winrate de cada campeón entre dos parches (solo con ≥ `min` partidas en ambos), los de mayor cambio primero. */
export function winrateImpact(
  before: ReadonlyArray<{ championId: number; games: number; wins: number }>,
  after: ReadonlyArray<{ championId: number; games: number; wins: number }>,
  min: number,
  name: (id: number) => string,
  mineIds: ReadonlySet<number> = new Set(),
): PatchImpact[] {
  const sum = (rows: typeof before) => {
    const m = new Map<number, { games: number; wins: number }>();
    for (const r of rows) {
      const e = m.get(r.championId) ?? { games: 0, wins: 0 };
      e.games += r.games;
      e.wins += r.wins;
      m.set(r.championId, e);
    }
    return m;
  };
  const a = sum(before);
  const b = sum(after);
  const out: PatchImpact[] = [];
  for (const [id, y] of b) {
    const x = a.get(id);
    if (!x || x.games < min || y.games < min) continue;
    out.push({
      championId: id,
      name: name(id),
      from: Math.round((x.wins / x.games) * 1000) / 10,
      to: Math.round((y.wins / y.games) * 1000) / 10,
      games: y.games,
    });
  }
  return out.sort(
    (p, q) =>
      Number(mineIds.has(q.championId)) - Number(mineIds.has(p.championId)) ||
      Math.abs(q.to - q.from) - Math.abs(p.to - p.from),
  );
}
