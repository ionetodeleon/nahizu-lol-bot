import { describe, expect, it } from 'vitest';
import { createItemIndex } from '@lolcoach/shared';
import { loadConfig } from '../src/config';
import { withInferredRoles } from '../src/lcu/champ-select';
import { buildPreGame } from '../src/pregame/builder';
import { ClientImporter } from '../src/pregame/importer';
import { evaluate, runScenario } from '../src/sim/check';
import { championLookup, toChampSelect } from '../src/sim/engine';
import { FakeLcu } from '../src/sim/fake-lcu';
import { loadSnapshot, simMeta } from '../src/sim/offline-data';
import { listScenarios, loadSimScenario } from '../src/sim/scenario';

const config = loadConfig({ MOCK: '1', SIM: '1' });
const data = loadSnapshot(config.fixturesDir);
const infos = listScenarios(config.scenariosDir);

describe('simulador: cada escenario es un bug que no puede volver', () => {
  it('hay un escenario por cada punto reportado', () => {
    const names = infos.map((i) => i.name);
    expect(names).toEqual(
      expect.arrayContaining([
        'samira-botas-reconocidas', // punto 1: botas no reconocidas
        'pyke-atrasado-vs-adelantado', // punto 2: amenaza según el estado del enemigo
        'samira-sin-saltos', // punto 4: la recomendación saltaba
        'samira-ranuras-meta', // punto 5: ranuras 4–6 con n y winrate
        'eventos-sin-ruido', // ventas falsas, ids pelados
        'samira-meta-estandar',
        'samira-alto-elo', // perfiles
        'samira-champ-select', // roles + importar
        'build-completa-intercambios', // build completa: modo intercambios
        'build-completa-sin-cambios',
      ]),
    );
  });

  for (const info of infos) {
    const sc = loadSimScenario(config.scenariosDir, info.name);
    if (!sc.game) continue;
    it(`${info.name}: ${info.title}`, () => {
      const frames = runScenario(sc, { config, data, meta: simMeta(sc.metaProfile).service });
      expect(evaluate(sc, frames, data)).toEqual([]);
    });
  }

  it('el nombre del archivo es el nombre del escenario', () => {
    for (const i of infos) expect(() => loadSimScenario(config.scenariosDir, i.name)).not.toThrow();
  });
});

describe('simulador: champ select de Samira (roles e "Importar todo")', () => {
  const sc = loadSimScenario(config.scenariosDir, 'samira-champ-select');
  const find = championLookup(data.champions);
  const { store, service } = simMeta();
  const enrich = (step: number) =>
    withInferredRoles(toChampSelect(sc, sc.champSelect!.steps[step]!, find), {
      championOf: (id) => data.champions.find((c) => c.key === id),
      roleCounts: (id) => store.roleCounts(id),
    });
  const pregame = (step: number, flashKey: 'D' | 'F') =>
    buildPreGame({
      cs: enrich(step),
      flashKey,
      data: { champions: data.champions, items: createItemIndex(data.items), runes: data.runes },
      deps: { store, meta: service, patch: () => '16.23' },
    });

  it('primero solo ves a tus aliados; los enemigos van apareciendo y se estima su rol', () => {
    expect(enrich(0).enemyRoles).toHaveLength(0);
    expect(enrich(1).myTeam.filter((p) => p.championId > 0).length).toBeGreaterThanOrEqual(3);
    const last = enrich(3);
    expect(last.enemyRoles).toHaveLength(5);
    expect(last.myPosition).toBe('bottom');
    // En la línea inferior el rival es Caitlyn (tirador) o Lux (soporte): se muestran los dos rivales de línea.
    const lane = last.laneOpponents.map(
      (l) => data.champions.find((c) => c.key === l.championId)?.id,
    );
    expect(lane).toEqual(expect.arrayContaining(['Caitlyn', 'Lux']));
  });

  it('la recomendación trae runas válidas, hechizos, build y la meta con su perfil y n', () => {
    const built = pregame(3, 'D');
    expect(built).not.toBeNull();
    const rec = built!.rec;
    expect(rec.position).toBe('bottom');
    expect(rec.meta).toMatchObject({ profile: 'standard', profileFallback: false });
    expect(rec.meta!.games).toBeGreaterThan(100);
    expect(rec.meta!.others[0]).toMatchObject({ profile: 'high_elo', coreDiffers: true });
    expect(rec.runes.selectedPerkIds).toHaveLength(6);
    expect(rec.itemSet.blocks.map((b) => b.name)).toEqual(
      expect.arrayContaining(['Iniciales', 'Core', 'Botas']),
    );
  });

  for (const key of ['D', 'F'] as const) {
    it(`"Importar todo" deja Destello en ${key} y activa la página de runas del cliente falso`, async () => {
      const rec = pregame(3, key)!.rec;
      const lcu = new FakeLcu();
      const result = await new ClientImporter(lcu, Date.now, async () => {}).all(rec, 1, false);
      expect(result.ok).toBe(true);
      const flash = 4;
      expect(key === 'D' ? lcu.state.spells.d : lcu.state.spells.f).toBe(flash);
      const mine = lcu.state.perkPages.find((p) => p.name.includes('Samira'));
      expect(mine?.isActive).toBe(true);
      expect(mine?.selectedPerkIds?.length).toBe(9); // 6 runas + 3 fragmentos
      expect((lcu.state.itemSets as { itemSets: unknown[] }).itemSets.length).toBe(1);
      // No tocó las páginas del usuario.
      expect(lcu.state.perkPages.filter((p) => p.name.startsWith('Mi página'))).toHaveLength(2);
    });
  }
});
