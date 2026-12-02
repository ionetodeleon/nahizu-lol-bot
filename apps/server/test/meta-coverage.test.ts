import { describe, expect, it } from 'vitest';
import { coverage, formatChampion, formatCoverage } from '../src/meta/coverage';
import { openMemoryDb } from '../src/db';
import type { ParticipantRow } from '../src/meta/extract';
import { MetaStore } from '../src/meta/store';

const row = (championId: number, role: string): ParticipantRow => ({
  championId,
  role,
  win: true,
  runePage: 'p',
  keystone: 8010,
  shards: '1,2,3',
  spells: '4,14',
  boots: 0,
  itemsFinal: [],
  enemyTags: [],
  startItems: null,
  first3: null,
  skillOrder: null,
  skillStart: null,
});
const NAMES: Record<number, string> = { 1: 'Ahri', 2: 'Brand', 3: 'Caitlyn', 4: 'Darius' };
const nameOf = (id: number) => NAMES[id] ?? `#${id}`;

let n = 0;
function seed() {
  const store = new MetaStore(openMemoryDb(), { minSample: 10 });
  const add = (champ: number, role: string, count: number, profile: 'standard' | 'high_elo') => {
    for (let i = 0; i < count; i++)
      store.insertMatch(
        {
          matchId: `M${n++}`,
          platform: 'la2',
          patch: '16.23',
          queue: 420,
          duration: 1800,
          hasTimeline: false,
        },
        [row(champ, role)],
        { profiles: [profile] },
      );
  };
  add(1, 'MIDDLE', 12, 'standard'); // Ahri: alcanza en el estándar
  add(1, 'MIDDLE', 30, 'high_elo');
  add(2, 'MIDDLE', 4, 'standard'); // Brand: no llega en el estándar pero sí en alto elo → respaldo
  add(2, 'MIDDLE', 25, 'high_elo');
  add(3, 'BOTTOM', 3, 'standard'); // Caitlyn: no llega en ninguno
  add(3, 'BOTTOM', 6, 'high_elo');
  add(3, 'UTILITY', 1, 'standard');
  store.aggregateAll();
  return store;
}

describe('cobertura de la meta (meta:status)', () => {
  it('cuenta campeón+rol con muestra suficiente sobre el total, por perfil', () => {
    const cov = coverage(seed(), '16.23', 10, [1, 2, 3, 4], nameOf);
    const std = cov.find((c) => c.profile === 'standard')!;
    const hi = cov.find((c) => c.profile === 'high_elo')!;
    expect(std).toMatchObject({ total: 4, enough: 1, championsWithoutData: 1 }); // Ahri ✓; Brand, Caitlyn BOT/UTILITY no llegan; Darius sin datos
    expect(hi).toMatchObject({ total: 3, enough: 2, championsWithoutData: 1 });
    expect(std.rows[0]).toMatchObject({ championId: 1, games: 12 }); // de más a menos partidas
  });

  it('lista los que no llegan con su n y avisa el respaldo del alto elo; --all lista todo', () => {
    const cov = coverage(seed(), '16.23', 10, [1, 2, 3, 4], nameOf);
    const text = formatCoverage(cov, { nameOf });
    expect(text).toContain('Builds (estándar)');
    expect(text).toContain('Alto elo');
    expect(text).toContain('1 de 4 campeón+rol con muestra suficiente (25 %)');
    expect(text).toMatch(/Brand\s+MIDDLE\s+n=\s*4 · faltan 6 → respaldo: Alto elo \(n=25\)/);
    expect(text).toMatch(/Caitlyn\s+UTILITY\s+n=\s*1 · faltan 9(?! → respaldo)/);
    expect(text).not.toMatch(/Ahri\s+MIDDLE\s+n=\s*12 ✓/); // sin --all no lista los que sí llegan
    expect(formatCoverage(cov, { nameOf, all: true })).toMatch(/Ahri\s+MIDDLE\s+n=\s*12 ✓/);
  });

  it('recorta la lista de los que no llegan y dice cuántos faltan mostrar', () => {
    const cov = coverage(seed(), '16.23', 10, [1, 2, 3, 4], nameOf);
    const text = formatCoverage(cov, { nameOf, limit: 1 });
    expect(text).toContain('más (--all para listar todo)');
  });

  it('--champ: cada rol en cada perfil y qué usaría la app', () => {
    const cov = coverage(seed(), '16.23', 10, [1, 2, 3, 4], nameOf);
    const brand = formatChampion(cov, 2, { nameOf });
    expect(brand).toContain('Brand');
    expect(brand).toContain('Builds (estándar): n=4 ·');
    expect(brand).toContain('Alto elo: n=25 ✓');
    expect(brand).toContain('Alto elo (respaldo: al estándar le faltan 6)');
    expect(formatChampion(cov, 1, { nameOf })).toContain('la app usa: Builds (estándar)');
    expect(formatChampion(cov, 3, { nameOf })).toContain('solo la heurística');
    expect(formatChampion(cov, 4, { nameOf })).toContain('Sin ninguna partida');
  });
});
