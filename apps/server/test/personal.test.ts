import { describe, expect, it, vi } from 'vitest';
import { CHAMPION_MAP, INDEX } from '../../../packages/shared/test/helpers/catalog';
import { openMemoryDb } from '../src/db';
import { MetaStore } from '../src/meta/store';
import { PersonalService } from '../src/personal/service';
import { apMatch, part, mkMatch } from './helpers/meta-fixtures';

/** Una partida donde yo (puuid "yo") juego Yone de MIDDLE. */
const mine = (id: string, win: boolean, version = '16.23.614.1') => {
  const m = apMatch(id, { yoneWins: win, version });
  m.info.participants = m.info.participants.map((p) =>
    p.championName === 'Yone' ? { ...p, puuid: 'yo' } : { ...p, puuid: `otro-${p.participantId}` },
  );
  m.info.gameDuration = 1700;
  return m;
};

function setup(ids: string[], wins: (id: string) => boolean) {
  const store = new MetaStore(openMemoryDb(), { minSample: 10 });
  const matchIds = vi.fn(
    async (_p: string, _u: string, o: { queue?: number; start?: number } = {}) =>
      o.queue === 420 && (o.start ?? 0) === 0 ? ids : [],
  );
  const svc = new PersonalService({
    store,
    api: () => ({
      matchIds: matchIds as never,
      match: (async (_p: string, id: string) => mine(id, wins(id))) as never,
      timeline: (async () => null) as never,
    }),
    items: () => INDEX,
    champions: () => CHAMPION_MAP,
    profile: () => 'standard',
    currentPatch: () => '16.23',
    log: { info() {}, warn() {} },
  });
  return { store, svc, matchIds };
}

describe('PersonalService', () => {
  it('baja mis partidas como perfil aparte (id con prefijo), es incremental y no mezcla con la meta', async () => {
    const ids = Array.from({ length: 12 }, (_, i) => `LA2_${i}`);
    const { store, svc, matchIds } = setup(ids, (id) => Number(id.split('_')[1]) % 4 !== 0);
    const r1 = await svc.collect('la2', 'yo');
    expect(r1).toMatchObject({ added: 12, already: 0 });
    expect(store.hasMatch('me:LA2_0')).toBe(true);
    expect(store.hasMatch('LA2_0')).toBe(false); // la meta de otros usa ids sin prefijo
    expect(svc.total()).toBe(12);
    // Segunda corrida: lo más nuevo ya está guardado → se corta enseguida.
    const r2 = await svc.collect('la2', 'yo');
    expect(r2.added).toBe(0);
    expect(r2.already).toBe(1);
    expect(matchIds).toHaveBeenCalled();
    // Mis campeones y mi tabla (solo mi participante, rol MIDDLE).
    expect(svc.champions()).toEqual([{ championId: 777, role: 'MIDDLE', games: 12, wins: 9 }]);
    const t = svc.table(777, 'MIDDLE');
    expect(t.games).toBe(12);
    expect(t.keystone[0]).toMatchObject({ games: 12 });
  });

  it('nunca entra al perfil público: la poda no lo borra y no hay partidas de la meta', async () => {
    const { store, svc } = setup(['LA2_1'], () => true);
    await svc.collect('la2', 'yo');
    const prune = store.pruneParticipants('99.1');
    expect(prune.deleted).toBe(0);
    expect(svc.total()).toBe(1);
    expect(
      store.total({ patch: '16.23', championId: 777, role: 'MIDDLE', profile: 'standard' }).games,
    ).toBe(0);
  });

  it('«Para vos»: aparece con ≥ 10 partidas y +5 puntos sobre la meta, y no con muestra chica', async () => {
    const ids = Array.from({ length: 14 }, (_, i) => `LA2_${i}`);
    const { store, svc } = setup(ids, () => true); // gano todas con mi runa clave
    await svc.collect('la2', 'yo');
    // La meta con esa misma runa clave rinde 50 %.
    const keystone = svc.table(777, 'MIDDLE').keystone[0]!.key;
    for (let i = 0; i < 40; i++)
      store.insertMatch(
        {
          matchId: `meta${i}`,
          platform: 'la2',
          patch: '16.23',
          queue: 420,
          duration: 1700,
          hasTimeline: false,
        },
        [
          {
            championId: 777,
            role: 'MIDDLE',
            win: i % 2 === 0,
            runePage: 'p',
            keystone: Number(keystone),
            shards: '1',
            spells: '4,14',
            boots: 0,
            itemsFinal: [],
            enemyTags: [],
            startItems: null,
            first3: null,
            skillOrder: null,
            skillStart: null,
          },
        ],
        { profiles: ['standard'] },
      );
    store.aggregateAll();
    const names = {
      keystone: () => 'Ritmo Letal',
      spells: (p: string) => p,
      item: (id: number) => `ítem ${id}`,
    };
    const badges = svc.badges(777, 'MIDDLE', 'Yone', names);
    const rune = badges.find((b) => b.kind === 'rune')!;
    expect(rune.text).toBe('A vos con Yone te va 50 % mejor con Ritmo Letal (14 partidas)');
    // Con 9 partidas propias no hay insignia.
    const few = setup(ids.slice(0, 9), () => true);
    await few.svc.collect('la2', 'yo');
    expect(few.svc.badges(777, 'MIDDLE', 'Yone', names)).toEqual([]);
  });

  it('sin acceso a Riot no hace nada ni rompe', async () => {
    const store = new MetaStore(openMemoryDb(), { minSample: 10 });
    const svc = new PersonalService({
      store,
      api: () => undefined,
      items: () => INDEX,
      champions: () => CHAMPION_MAP,
      profile: () => 'standard',
      currentPatch: () => '16.23',
      log: { info() {}, warn() {} },
    });
    expect(await svc.collect('la2', 'yo')).toEqual({ added: 0, already: 0, skipped: 0 });
    void part;
    void mkMatch;
  });
});
