import { describe, expect, it, vi } from 'vitest';
import type { ChampSelectState, MatchupSheet } from '@lolcoach/shared';
import { CHAMPION_MAP } from '../../../packages/shared/test/helpers/catalog';
import { openMemoryDb } from '../src/db';
import { MatchupService } from '../src/matchup/service';
import { MetaStore } from '../src/meta/store';

const SPELLS = [
  { key: 'Q' as const, name: 'Golpe', cooldown: [6, 5], description: 'Daño.' },
  { key: 'W' as const, name: 'Red', cooldown: [14, 12], description: 'Inmoviliza.' },
  { key: 'E' as const, name: 'Salto', cooldown: [10], description: 'Salta.' },
  { key: 'R' as const, name: 'Final', cooldown: [100], description: 'Daño.' },
];
const cs = (over: Partial<ChampSelectState> = {}): ChampSelectState => ({
  phase: 'BAN_PICK',
  localCellId: 0,
  myTeam: [],
  theirTeam: [],
  myChampionId: 777, // Yone
  myChampionLocked: true,
  myPosition: 'middle',
  laneOpponentChampionId: 134, // Syndra
  bans: [],
  enemyRoles: [],
  laneOpponents: [],
  queueId: 420,
  mySide: null,
  timer: null,
  ...over,
});

function setup(llm: unknown = null) {
  const store = new MetaStore(openMemoryDb(), { minSample: 10 });
  const db = store.database();
  const published: Array<MatchupSheet | null> = [];
  const spells = { get: vi.fn(async () => SPELLS) };
  const svc = new MatchupService({
    state: { setMatchup: (s: MatchupSheet | null) => published.push(s) } as never,
    db,
    store,
    spells,
    champions: () => [...CHAMPION_MAP.values()],
    currentPatch: () => '16.23',
    profile: () => 'standard',
    llm: () => llm as never,
    minSample: 10,
    log: { warn() {} },
  });
  return { svc, published, spells, db };
}
const tick = () => new Promise((r) => setTimeout(r, 30));

describe('MatchupService', () => {
  it('sin IA: datos duros; guarda la ficha y la reutiliza (no vuelve a pedir las habilidades)', async () => {
    const { svc, published, spells } = setup();
    svc.onChampSelect(cs());
    await tick();
    const sheet = published.at(-1)!;
    expect(sheet.me).toBe('Yone');
    expect(sheet.rival).toBe('Syndra');
    expect(sheet.bullets.every((b) => b.source === 'datos')).toBe(true);
    expect(sheet.bullets[0]!.text).toMatch(/Esquivá su W \(Red\): enfría 14 s/);
    expect(spells.get).toHaveBeenCalledTimes(1);
    // Otro champ select con el mismo cruce: sale de la caché.
    svc.onChampSelect(cs({ myPosition: 'top' }));
    await tick();
    expect(spells.get).toHaveBeenCalledTimes(1);
    expect(published.at(-1)!.rival).toBe('Syndra');
  });

  it('con IA: usa su redacción si los números están en los datos; si inventa una cifra, deja los datos duros', async () => {
    const good = setup({
      chatJson: vi.fn(async (a: { validate: (d: unknown) => string[] }) => {
        const data = {
          bullets: [
            'Esquivá su W: enfría 14 s al nivel 1.',
            'Pega fuerte en los niveles 6, 9 y 11.',
          ],
        };
        expect(a.validate(data)).toEqual([]);
        return { data };
      }),
    });
    good.svc.onChampSelect(cs());
    await tick();
    expect(good.published.at(-1)!.bullets.map((b) => b.source)).toEqual(['ia', 'ia']);

    const bad = setup({
      chatJson: vi.fn(async () => {
        throw new Error('respuesta inválida');
      }),
    });
    bad.svc.onChampSelect(cs());
    await tick();
    expect(bad.published.at(-1)!.bullets.every((b) => b.source === 'datos')).toBe(true);
  });

  it('se retira cuando se ve ya no hay rival de línea o se sale del champ select', async () => {
    const { svc, published } = setup();
    svc.onChampSelect(cs());
    await tick();
    svc.onChampSelect(cs({ laneOpponentChampionId: null }));
    expect(published.at(-1)).toBeNull();
    svc.onChampSelect(null);
  });
});
