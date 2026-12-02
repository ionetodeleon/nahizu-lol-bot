import fs from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import type { SpellFact } from '@lolcoach/shared';
import type { DdragonClient } from '../ddragon/client';

const Raw = z.object({
  data: z.record(
    z.string(),
    z.object({
      spells: z
        .array(
          z.object({
            name: z.string(),
            description: z.string().default(''),
            cooldown: z.array(z.number()).default([]),
          }),
        )
        .min(4),
    }),
  ),
});

const strip = (s: string) =>
  s
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

/** Habilidades (Q, W, E, R) de un campeón desde Data Dragon, guardadas en disco por parche (no se pide dos veces). */
export class ChampionSpells {
  private readonly memo = new Map<string, SpellFact[] | null>();

  constructor(
    private readonly o: {
      dataDir: string;
      client: Pick<DdragonClient, 'fetchChampion'>;
      version: () => string | null;
      locale: string;
      log?: { warn(o: object, m?: string): void };
    },
  ) {}

  async get(championId: string): Promise<SpellFact[] | null> {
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
    let spells: SpellFact[] | null = null;
    try {
      const raw = fs.existsSync(file)
        ? (JSON.parse(fs.readFileSync(file, 'utf8')) as unknown)
        : await this.o.client.fetchChampion(version, this.o.locale, championId);
      const parsed = Raw.parse(raw);
      const c = parsed.data[championId] ?? Object.values(parsed.data)[0];
      if (c) {
        spells = (['Q', 'W', 'E', 'R'] as const).map((k, i) => ({
          key: k,
          name: c.spells[i]!.name,
          cooldown: c.spells[i]!.cooldown,
          description: strip(c.spells[i]!.description),
        }));
        if (!fs.existsSync(file)) {
          fs.mkdirSync(path.dirname(file), { recursive: true });
          fs.writeFileSync(file, JSON.stringify(parsed));
        }
      }
    } catch (err) {
      this.o.log?.warn({ err: String(err), championId }, 'Matchup: sin las habilidades del rival');
    }
    this.memo.set(key, spells);
    return spells;
  }
}
