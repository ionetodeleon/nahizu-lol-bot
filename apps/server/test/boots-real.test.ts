/**
 * Con el `item.json` REAL: todo lo que son botas (por tag o por receta desde las Botas básicas) se reconoce como "botas hechas".
 * Se salta solo si todavía no corriste `pnpm ddragon:sync`.
 */
import fs from 'node:fs';
import path from 'node:path';
import { createItemIndex, type Item } from '@lolcoach/shared';
import { describe, expect, it } from 'vitest';
import { loadConfig } from '../src/config';
import { normalizeItems } from '../src/ddragon/normalize';
import { compareVersions } from '../src/ddragon/store';

const dir = path.join(loadConfig().dataDir, 'ddragon');
function catalog(): Item[] | undefined {
  if (!fs.existsSync(dir)) return undefined;
  const v = fs
    .readdirSync(dir)
    .filter((x) => fs.existsSync(path.join(dir, x, 'es_MX', 'item.json')))
    .sort(compareVersions)
    .at(-1);
  if (!v) return undefined;
  return normalizeItems(
    JSON.parse(fs.readFileSync(path.join(dir, v, 'es_MX', 'item.json'), 'utf8')),
    v,
  );
}
const items = catalog();

describe.skipIf(!items)('botas del Data Dragon real', () => {
  it('todas las botas de nivel 2 y 3 (compradas o mejoradas por misión) cuentan como "ya tengo botas"', () => {
    const index = createItemIndex(items!);
    const boots = items!.filter(
      (i) =>
        i.id !== 1001 &&
        (i.tags.includes('Boots') ||
          index.byId.get(1001)?.into.includes(i.id) ||
          i.kind === 'boots'),
    );
    expect(boots.length).toBeGreaterThan(5);
    const missed = boots
      .filter((b) => !index.isUpgradedBoots(b.id))
      .map((b) => `${b.id} ${b.name}`);
    expect(missed).toEqual([]);
    // y lo que se arma a partir de unas botas (receta) también
    const fromBoots = items!.filter((i) => i.from.some((f) => index.isBoots(f)) && i.id !== 1001);
    for (const i of fromBoots) expect(index.isUpgradedBoots(i.id), `${i.id} ${i.name}`).toBe(true);
  });
});
