/**
 * Valida la clasificación contra el `item.json` REAL de Data Dragon.
 * Se salta solo si todavía no corriste `pnpm ddragon:sync` (hay que tener la caché en `data/ddragon`).
 * Si falla, correr `pnpm ddragon:audit` y ajustar `ITEM_KIND_OVERRIDES` (src/ddragon/normalize.ts).
 */
import fs from 'node:fs';
import path from 'node:path';
import type { Item, ItemKind } from '@lolcoach/shared';
import { describe, expect, it } from 'vitest';
import { loadConfig } from '../src/config';
import { auditItems, autoUpgrades, formatAudit } from '../src/ddragon/audit';
import { normalizeItems } from '../src/ddragon/normalize';
import { compareVersions } from '../src/ddragon/store';

const dataDir = loadConfig().dataDir; // misma resolución que el server y `pnpm ddragon:sync`
const ddragonDir = path.join(dataDir, 'ddragon');

function latestRealItems(): { version: string; items: Item[] } | undefined {
  if (!fs.existsSync(ddragonDir)) return undefined;
  const versions = fs
    .readdirSync(ddragonDir)
    .filter((v) => fs.existsSync(path.join(ddragonDir, v, 'es_MX', 'item.json')))
    .sort(compareVersions);
  const version = versions.at(-1);
  if (!version) return undefined;
  const json = JSON.parse(
    fs.readFileSync(path.join(ddragonDir, version, 'es_MX', 'item.json'), 'utf8'),
  );
  // La clasificación se valida sobre lo comprable en la Grieta; el catálogo completo (con mejoras de misiones) se revisa aparte.
  return { version, items: normalizeItems(json, version).filter((i) => i.purchasable) };
}

/** Catálogo COMPLETO (comprables o no) del último parche cacheado. */
function latestRealCatalog(): Item[] | undefined {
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
  return normalizeItems(json, version);
}

const real = latestRealItems();
const catalog = latestRealCatalog();

/** Ids estables y conocidos. Si un id ya no existe en el parche se omite (no falla). */
const KNOWN: Record<number, ItemKind> = {
  1001: 'boots', // Botas
  3006: 'boots', // Grebas de berserker
  3047: 'boots', // Botas blindadas
  3111: 'boots', // Botas de mercurio
  3172: 'boots', // Grebas de Armacero (sin tag Boots)
  3168: 'boots', // Camino Inmortal (tier 3)
  1082: 'starter', // Sello de la Oscuridad
  2051: 'starter', // Cuerno del Guardián
  3865: 'starter', // Mapamundi
  1055: 'starter', // Hoja de Doran
  1054: 'starter', // Escudo de Doran
  1056: 'starter', // Anillo de Doran
  2003: 'consumable', // Poción de vida
  3340: 'trinket', // Tótem de visión
  1036: 'component', // Espada larga
  1038: 'component', // Espada BF
  1042: 'component', // Daga
  3153: 'legendary', // Hoja del rey arruinado
  3089: 'legendary', // Sombrero mortal de Rabadon
  3157: 'legendary', // Reloj de arena de Zhonya
};

describe.skipIf(!real)('clasificación de ítems contra item.json real', () => {
  const { version, items } = real ?? { version: '', items: [] };
  const byId = new Map(items.map((i) => [i.id, i]));

  it('los ítems conocidos tienen el tipo esperado', () => {
    const wrong = Object.entries(KNOWN)
      .map(([id, kind]) => ({ item: byId.get(Number(id)), kind }))
      .filter((x): x is { item: Item; kind: ItemKind } => !!x.item && x.item.kind !== x.kind)
      .map((x) => `${x.item.id} ${x.item.name}: esperado ${x.kind}, salió ${x.item.kind}`);
    expect(wrong, `parche ${version}`).toEqual([]);
  });

  it('todas las botas (incluidas tier 2 con `into`) quedan como boots', () => {
    const bad = items
      .filter((i) => i.tags.includes('Boots') && i.kind !== 'boots')
      .map((i) => i.name);
    expect(bad).toEqual([]);
  });

  it('hay una cantidad razonable de legendarios', () => {
    const n = items.filter((i) => i.kind === 'legendary').length;
    expect(n).toBeGreaterThanOrEqual(60);
    expect(n).toBeLessThanOrEqual(125); // 107 en el parche 16.23 (sin mejoras de Ornn ni variantes)
  });

  it('no quedan ítems con id de variantes (>= 10000)', () => {
    expect(items.filter((i) => i.id >= 10_000).map((i) => i.id)).toEqual([]);
  });

  it('se extraen las pasivas (la mayoría de los legendarios tiene al menos una)', () => {
    const legendaries = items.filter((i) => i.kind === 'legendary');
    const withPassives = legendaries.filter((i) => i.passives.length > 0).length;
    expect(
      withPassives / legendaries.length,
      'si falla: revisar el formato de <passive> en la descripción',
    ).toBeGreaterThan(0.6);
  });

  it('no quedan ítems "other" (todo se clasifica o se corrige por override)', () => {
    expect(items.filter((i) => i.kind === 'other').map((i) => `${i.id} ${i.name}`)).toEqual([]);
  });

  it('la auditoría no marca ítems sospechosos', () => {
    const audit = auditItems(items);
    expect(audit.suspicious, formatAudit(version, audit)).toEqual([]);
  });
});

describe.skipIf(!!real)('clasificación de ítems contra item.json real (sin datos)', () => {
  it.skip('corré `pnpm ddragon:sync` para habilitar estas pruebas', () => {});
});

/** Ítems de misiones de rol y evoluciones: tienen que tener nombre aunque no se puedan comprar (si no, la UI los mostraba como números). */
describe.skipIf(!catalog)('catálogo completo contra item.json real', () => {
  const all = catalog ?? [];
  const byId = new Map(all.map((i) => [i.id, i]));

  it('incluye ítems no comprables (misiones de rol, evoluciones, mejoras de Ornn), con nombre e ícono', () => {
    const nonBuyable = all.filter((i) => !i.purchasable);
    expect(nonBuyable.length).toBeGreaterThan(50);
    expect(nonBuyable.every((i) => i.name.length > 0 && i.icon.endsWith('.png'))).toBe(true);
  });

  it('los ítems que aparecieron sin nombre en una partida real (3867 de soporte, 1105 de jungla) están en el catálogo', () => {
    for (const id of [3867, 1105]) {
      expect(byId.get(id), `ítem ${id}`).toBeDefined();
      expect(byId.get(id)?.name).not.toMatch(/^\d+$/);
    }
  });

  it('las evoluciones reportadas se reconocen como mejoras automáticas (no como ventas)', () => {
    const pairs = autoUpgrades(all);
    const to = new Set(pairs.map((p) => p.to.id));
    expect(
      to.has(3867),
      'Botín de los mundos (3867) debería ser la mejora de un ítem anterior de la línea de soporte',
    ).toBe(true);
    expect(pairs.length).toBeGreaterThan(5);
  });
});
