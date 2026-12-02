/**
 * Los ids de `archetypes.json` tienen que existir y ser comprables en el `item.json` REAL.
 * Se salta solo si todavía no corriste `pnpm ddragon:sync`. Si falla, un parche renombró/quitó un ítem: editar el JSON (no hace falta tocar código).
 */
import fs from 'node:fs';
import path from 'node:path';
import { ARCHETYPES, templateItemIds, type Item } from '@lolcoach/shared';
import { describe, expect, it } from 'vitest';
import { loadConfig } from '../src/config';
import { normalizeItems } from '../src/ddragon/normalize';
import { compareVersions } from '../src/ddragon/store';

const ddragonDir = path.join(loadConfig().dataDir, 'ddragon');
function latest(): { version: string; items: Item[] } | undefined {
  if (!fs.existsSync(ddragonDir)) return undefined;
  const version = fs
    .readdirSync(ddragonDir)
    .filter((v) => fs.existsSync(path.join(ddragonDir, v, 'es_MX', 'item.json')))
    .sort(compareVersions)
    .at(-1);
  if (!version) return undefined;
  const json = JSON.parse(
    fs.readFileSync(path.join(ddragonDir, version, 'es_MX', 'item.json'), 'utf8'),
  );
  return { version, items: normalizeItems(json, version) };
}

const real = latest();
describe.skipIf(!real)('plantillas de build contra el item.json real', () => {
  it('todos los ítems de las plantillas existen y se pueden comprar', () => {
    const byId = new Map(real!.items.map((i) => [i.id, i]));
    const problems = templateItemIds().flatMap((id) => {
      const it = byId.get(id);
      if (!it) return [`${id}: no existe en ${real!.version}`];
      return it.purchasable ? [] : [`${id} (${it.name}): no es comprable`];
    });
    expect(problems).toEqual([]);
  });

  it('los pools de core son legendarios y las botas son botas mejoradas', () => {
    const byId = new Map(real!.items.map((i) => [i.id, i]));
    for (const [name, t] of Object.entries(ARCHETYPES.archetypes)) {
      for (const id of t.core.flat()) expect(byId.get(id)?.kind, `${name}/${id}`).toBe('legendary');
      for (const id of t.botas) expect(byId.get(id)?.kind, `${name}/${id}`).toBe('boots');
    }
  });
});
