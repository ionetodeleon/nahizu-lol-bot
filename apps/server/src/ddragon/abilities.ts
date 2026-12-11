import fs from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import { DDRAGON_BASE, type DdragonClient } from './client';

const strip = (s: string) =>
  s
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<[^>]+>/g, '')
    .replace(/\s+/g, ' ')
    .trim();

const Raw = z.object({
  data: z.record(
    z.string(),
    z.object({
      passive: z.object({
        name: z.string(),
        description: z.string().default(''),
        image: z.object({ full: z.string() }),
      }),
      spells: z
        .array(
          z.object({
            name: z.string(),
            description: z.string().default(''),
            tooltip: z.string().optional(),
            cooldownBurn: z.string().default(''),
            costBurn: z.string().default(''),
            image: z.object({ full: z.string() }),
          }),
        )
        .min(4),
    }),
  ),
});

export interface Ability {
  /** P, Q, W, E o R. */
  key: 'P' | 'Q' | 'W' | 'E' | 'R';
  name: string;
  /** Descripción corta (sin etiquetas). */
  description: string;
  /** Enfriamiento por nivel («12/11/10/9/8»), vacío en la pasiva. */
  cooldown: string;
  cost: string;
  icon: string;
}

/** Pasiva y Q/W/E/R de un campeón (nombre, descripción corta, enfriamiento e ícono) desde Data Dragon, en disco por parche. */
export class ChampionAbilities {
  private readonly memo = new Map<string, Ability[] | null>();

  constructor(
    private readonly o: {
      dataDir: string;
      client: Pick<DdragonClient, 'fetchChampion'>;
      version: () => string | null;
      locale: string;
      log?: { warn(o: object, m?: string): void };
    },
  ) {}

  async get(championId: string): Promise<Ability[] | null> {
    const version = this.o.version();
    if (!version) return null;
    const key = `${version}|${championId}`;
    if (this.memo.has(key)) return this.memo.get(key) ?? null;
    const file = path.join(
      this.o.dataDir,
      'ddragon',
      version,
      `champ-${this.o.locale}-${championId}.json`,
    );
    let out: Ability[] | null = null;
    try {
      const raw = fs.existsSync(file)
        ? (JSON.parse(fs.readFileSync(file, 'utf8')) as unknown)
        : await this.o.client.fetchChampion(version, this.o.locale, championId);
      const parsed = Raw.parse(raw);
      const c = parsed.data[championId] ?? Object.values(parsed.data)[0];
      if (c) {
        const img = (dir: string, full: string) =>
          `${DDRAGON_BASE}/cdn/${version}/img/${dir}/${full}`;
        out = [
          {
            key: 'P',
            name: c.passive.name,
            description: strip(c.passive.description),
            cooldown: '',
            cost: '',
            icon: img('passive', c.passive.image.full),
          },
          ...(['Q', 'W', 'E', 'R'] as const).map((k, i) => ({
            key: k,
            name: c.spells[i]!.name,
            description: strip(c.spells[i]!.description),
            cooldown: c.spells[i]!.cooldownBurn,
            cost: c.spells[i]!.costBurn,
            icon: img('spell', c.spells[i]!.image.full),
          })),
        ];
        if (!fs.existsSync(file)) {
          fs.mkdirSync(path.dirname(file), { recursive: true });
          fs.writeFileSync(file, JSON.stringify(parsed));
        }
      }
    } catch (err) {
      this.o.log?.warn({ err: String(err), championId }, 'Habilidades del campeón no disponibles');
    }
    this.memo.set(key, out);
    return out;
  }
}
