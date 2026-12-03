/**
 * Recorre TODAS las imágenes del parche vigente (campeones, splash, ítems, runas, fragmentos, hechizos y aumentos) y verifica que cada URL
 * responda 200. Usa la red: corre con `CHECK_IMAGES=1 pnpm --filter @lolcoach/server test image-urls` (y en el workflow `images.yml`).
 */
import { describe, expect, it } from 'vitest';
import { STAT_SHARDS, augmentIconUrl, splashImageUrl } from '@lolcoach/shared';
import { parseCatalog } from '../src/augments/catalog';
import {
  DDRAGON_CDN,
  normalizeChampions,
  normalizeItems,
  normalizeRunes,
  normalizeSpells,
} from '../src/ddragon/normalize';

const run = process.env.CHECK_IMAGES === '1';
const json = async (url: string): Promise<unknown> => {
  const r = await fetch(url, { signal: AbortSignal.timeout(30_000) });
  if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`);
  return r.json();
};

async function check(urls: string[]): Promise<string[]> {
  const bad: string[] = [];
  const queue = [...new Set(urls)];
  const worker = async () => {
    for (let u = queue.pop(); u; u = queue.pop()) {
      let ok = false;
      for (let attempt = 0; attempt < 2 && !ok; attempt++) {
        try {
          const r = await fetch(u, { method: 'HEAD', signal: AbortSignal.timeout(20_000) });
          ok = r.status === 200;
        } catch {
          /* reintento */
        }
      }
      if (!ok) bad.push(u);
    }
  };
  await Promise.all(Array.from({ length: 24 }, worker));
  return bad;
}

describe.skipIf(!run)('imágenes del parche vigente responden 200', { timeout: 600_000 }, () => {
  it('campeones, splash, ítems, runas, fragmentos, hechizos y aumentos', async () => {
    const versions = (await json(
      `${DDRAGON_CDN.replace('/cdn', '')}/api/versions.json`,
    )) as string[];
    const v = versions[0]!;
    const base = `${DDRAGON_CDN}/${v}/data/es_MX`;
    const champs = normalizeChampions(await json(`${base}/champion.json`), v);
    const items = normalizeItems(await json(`${base}/item.json`), v);
    const trees = normalizeRunes(await json(`${base}/runesReforged.json`));
    const spells = normalizeSpells(await json(`${base}/summoner.json`), v);
    const arena = await json('https://raw.communitydragon.org/latest/cdragon/arena/es_mx.json');
    const augments = parseCatalog(arena);

    const urls = [
      ...champs.map((c) => c.icon),
      ...champs.map((c) => splashImageUrl(c.id)),
      ...items.map((i) => i.icon),
      ...trees.flatMap((t) => [t.icon, ...t.slots.flat().map((r) => r.icon)]),
      ...Object.values(STAT_SHARDS).map((s) => s.icon),
      ...spells.map((s) => s.icon),
      ...augments.flatMap((a) => (a.icon ? [a.icon] : [])),
    ];
    expect(champs.length).toBeGreaterThan(150);
    expect(augments.length).toBeGreaterThan(100);
    expect(augments.every((a) => a.icon)).toBe(true);
    expect(augmentIconUrl('Assets/UX/x.png')).toBe(
      'https://raw.communitydragon.org/latest/game/assets/ux/x.png',
    );
    const bad = await check(urls);
    expect(
      bad,
      `URLs que no devuelven 200 (${bad.length} de ${urls.length}): ${bad.slice(0, 15).join('\n')}`,
    ).toEqual([]);
  });
});

describe('fuentes de imágenes', () => {
  it('runas y splash van sin versión; fragmentos y aumentos desde Community Dragon', () => {
    const [t] = normalizeRunes([
      {
        id: 8100,
        key: 'Domination',
        icon: 'perk-images/Styles/7200_Domination.png',
        name: 'Dominación',
        slots: [
          {
            runes: [
              {
                id: 8112,
                key: 'Electrocute',
                icon: 'perk-images/Styles/Domination/Electrocute/Electrocute.png',
                name: 'Electrocutar',
                shortDesc: '',
                longDesc: '',
              },
            ],
          },
        ],
      },
    ]);
    expect(t!.icon).toBe(
      'https://ddragon.leagueoflegends.com/cdn/img/perk-images/Styles/7200_Domination.png',
    );
    expect(splashImageUrl('Aatrox')).toBe(
      'https://ddragon.leagueoflegends.com/cdn/img/champion/splash/Aatrox_0.jpg',
    );
    expect(STAT_SHARDS[5008]!.icon).toContain('communitydragon.org');
  });
  it('el catálogo de aumentos trae el ícono', () => {
    const [a] = parseCatalog({
      augments: [
        { id: 1, name: 'X', rarity: 0, iconSmall: 'assets/ux/cherry/augments/icons/x_small.png' },
      ],
    });
    expect(a!.icon).toBe(
      'https://raw.communitydragon.org/latest/game/assets/ux/cherry/augments/icons/x_small.png',
    );
  });
});
