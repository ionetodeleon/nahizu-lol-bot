import fs from 'node:fs';
import path from 'node:path';
import { AugmentInfo, augmentIconUrl, type AugmentRarity } from '@lolcoach/shared';

/**
 * Catálogo de aumentos (nombre, rareza, descripción) para mostrar nombres en español en vez de ids.
 * Fuente: los datos públicos de CommunityDragon (el mismo origen que usan las herramientas de la comunidad); Data Dragon no los trae.
 * Se baja una vez por semana con caché en la carpeta de datos; si no hay red se usa la caché y, sin caché, el id se muestra como «Aumento N».
 * El formato exacto de estos archivos NO está garantizado por Riot: el lector acepta las dos formas conocidas y descarta lo que no entiende.
 */

const RARITY_BY_NUMBER: Record<number, AugmentRarity> = { 0: 'silver', 1: 'gold', 2: 'prismatic' };

function rarityOf(v: unknown): AugmentRarity {
  if (typeof v === 'number') return RARITY_BY_NUMBER[v] ?? 'silver';
  if (typeof v === 'string') {
    const t = v.toLowerCase();
    if (t.includes('prism')) return 'prismatic';
    if (t.includes('gold')) return 'gold';
  }
  return 'silver';
}

const stripTags = (s: string): string =>
  s
    .replace(/<[^>]*>/g, ' ')
    .replace(/@[^@\s]+@/g, '#') // valores calculados del juego (@MaxStacks@): no los conocemos
    .replace(/\s+/g, ' ')
    .trim();

/** Acepta `{ augments: [...] }` (arena/es_mx.json) o directamente una lista (cherry-augments.json). */
export function parseCatalog(raw: unknown): AugmentInfo[] {
  const list = Array.isArray(raw)
    ? raw
    : raw && typeof raw === 'object' && Array.isArray((raw as { augments?: unknown }).augments)
      ? (raw as { augments: unknown[] }).augments
      : [];
  const out: AugmentInfo[] = [];
  for (const e of list) {
    if (!e || typeof e !== 'object') continue;
    const o = e as Record<string, unknown>;
    const id = o.id;
    const name = o.name ?? o.nameTRA ?? o.apiName;
    if (typeof id !== 'number' || !Number.isInteger(id) || typeof name !== 'string' || !name)
      continue;
    const desc = o.desc ?? o.description ?? o.tooltip;
    const parsed = AugmentInfo.safeParse({
      id,
      name: stripTags(name),
      description: typeof desc === 'string' ? stripTags(desc).slice(0, 400) : '',
      rarity: rarityOf(o.rarity),
      ...(augmentIconUrl(
        typeof o.iconSmall === 'string' ? o.iconSmall : (o.iconLarge as string | undefined),
      )
        ? {
            icon: augmentIconUrl(
              typeof o.iconSmall === 'string' ? o.iconSmall : (o.iconLarge as string | undefined),
            )!,
          }
        : {}),
    });
    if (parsed.success) out.push(parsed.data);
  }
  return out;
}

const WEEK = 7 * 24 * 3600 * 1000;

export class AugmentCatalog {
  private map = new Map<number, AugmentInfo>();
  private readonly file: string;

  constructor(
    private readonly o: {
      dataDir: string;
      /** Idioma de Data Dragon (`es_MX`); CommunityDragon lo usa en minúsculas. */
      locale: string;
      fetch?: typeof fetch;
      now?: () => number;
      /** Sin red (simulador / pruebas): solo la lista que se pase. */
      offline?: readonly AugmentInfo[];
      log?: { warn: (o: object, m: string) => void };
    },
  ) {
    this.file = path.join(o.dataDir, 'augments-catalog.json');
    if (o.offline) this.set(o.offline);
    else this.loadCache();
  }

  get(): ReadonlyMap<number, AugmentInfo> {
    return this.map;
  }

  private set(list: readonly AugmentInfo[]): void {
    this.map = new Map(list.map((a) => [a.id, a]));
  }

  private loadCache(): { at: number } | null {
    try {
      const j = JSON.parse(fs.readFileSync(this.file, 'utf8')) as { at: number; list: unknown };
      const list = parseCatalog(j.list);
      if (list.length > 0) this.set(list);
      return { at: j.at };
    } catch {
      return null;
    }
  }

  /** Baja el catálogo si la caché tiene más de una semana (o no existe). Nunca lanza: sin red queda lo que había. */
  async refresh(): Promise<void> {
    if (this.o.offline) return;
    const now = (this.o.now ?? Date.now)();
    const cached = this.loadCache();
    if (cached && now - cached.at < WEEK && this.map.size > 0) return;
    const f = this.o.fetch ?? fetch;
    const loc = this.o.locale.toLowerCase();
    const urls = [
      `https://raw.communitydragon.org/latest/cdragon/arena/${loc}.json`,
      `https://raw.communitydragon.org/latest/plugins/rcp-be-lol-game-data/global/${loc}/v1/cherry-augments.json`,
    ];
    const all = new Map<number, AugmentInfo>(this.map);
    let got = 0;
    for (const url of urls) {
      try {
        const res = await f(url, { signal: AbortSignal.timeout(20_000) });
        if (!res.ok) continue;
        const list = parseCatalog(await res.json());
        for (const a of list) {
          const prev = all.get(a.id);
          all.set(a.id, prev && !a.description ? { ...a, description: prev.description } : a);
        }
        got += list.length;
      } catch (err) {
        this.o.log?.warn({ url, err: String(err) }, 'Aumentos: no pude bajar el catálogo');
      }
    }
    if (got === 0) return;
    this.set([...all.values()]);
    fs.mkdirSync(this.o.dataDir, { recursive: true });
    fs.writeFileSync(this.file, JSON.stringify({ at: now, list: [...all.values()] }));
  }
}
