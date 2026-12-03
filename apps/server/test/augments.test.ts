import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { createItemIndex, type AugmentInfo } from '@lolcoach/shared';
import { AugmentCatalog, parseCatalog } from '../src/augments/catalog';
import { AugmentService } from '../src/augments/service';
import { openMemoryDb } from '../src/db';
import {
  arenaItems,
  arenaWin,
  augmentsOf,
  participantRow,
  subteamPartner,
} from '../src/meta/extract';
import { buildMetaFile, importMetaFile, packMetaFile, unpackMetaFile } from '../src/meta/share';
import { MetaStore } from '../src/meta/store';
import { parseAllGameData } from '../src/liveclient/parse';
import { Match, MatchParticipant } from '../src/riot/endpoints';

const part = (o: Record<string, unknown>) =>
  MatchParticipant.parse({
    participantId: 1,
    championId: 360,
    championName: 'Samira',
    teamId: 100,
    win: false,
    summoner1Id: 4,
    summoner2Id: 7,
    perks: { statPerks: { defense: 1, flex: 2, offense: 3 }, styles: [] },
    ...o,
  });
const match = (ps: ReturnType<typeof part>[], queueId = 1700) =>
  Match.parse({
    metadata: { matchId: 'LA2_1' },
    info: { gameVersion: '16.23.1', queueId, gameDuration: 900, participants: ps },
  });
const INDEX = createItemIndex([]);
const ctx = (arena: boolean) => ({
  champions: new Map(),
  items: INDEX,
  tagsByTeam: new Map(),
  role: 'ALL',
  ...(arena ? { arena: true } : {}),
});

describe('extracción de aumentos (Arena y ARAM Caos)', () => {
  it('lee playerAugment1..6 sin ceros ni repetidos', () => {
    const p = part({
      playerAugment1: 11,
      playerAugment2: 0,
      playerAugment3: 12,
      playerAugment4: 11,
    });
    expect(augmentsOf(p)).toEqual([11, 12]);
    expect(augmentsOf(part({}))).toEqual([]);
  });

  it('Arena: «ganar» es quedar entre los 4 primeros; sin puesto usa win', () => {
    expect(arenaWin(part({ subteamPlacement: 4, win: false }))).toBe(true);
    expect(arenaWin(part({ subteamPlacement: 5, win: true }))).toBe(false);
    expect(arenaWin(part({ win: true }))).toBe(true);
  });

  it('Arena: dúo por subequipo, ítems crudos y sin composición enemiga', () => {
    const a = part({
      participantId: 1,
      championId: 360,
      playerSubteamId: 3,
      subteamPlacement: 2,
      item0: 3031,
      item1: 6672,
      item6: 3340,
      playerAugment1: 21,
    });
    const b = part({ participantId: 2, championId: 412, playerSubteamId: 3, subteamPlacement: 2 });
    const c = part({ participantId: 3, championId: 12, playerSubteamId: 4, subteamPlacement: 7 });
    const m = match([a, b, c]);
    expect(subteamPartner(m, a)).toBe(412);
    expect(arenaItems(a)).toEqual([3031, 6672]); // el amuleto (item6) no cuenta
    const row = participantRow(m, a, ctx(true));
    expect(row).toMatchObject({
      role: 'ALL',
      win: true,
      partner: 412,
      opponent: 0,
      itemsFinal: [3031, 6672],
      enemyTags: [],
      augments: [21],
    });
  });

  it('ARAM Caos: guarda los aumentos y mantiene el resto del flujo', () => {
    const a = part({ playerAugment1: 31, playerAugment2: 32, win: true });
    const row = participantRow(match([a], 2400), a, ctx(false));
    expect(row.augments).toEqual([31, 32]);
    expect(row.win).toBe(true);
  });
});

describe('agregación, publicación y servicio', () => {
  const store = () => new MetaStore(openMemoryDb(), { minSample: 5 });
  const seed = (s: MetaStore, profile: 'arena' | 'mayhem', champ: number, n: number, id = 9001) => {
    for (let i = 0; i < n; i++)
      s.insertMatch(
        {
          matchId: `${profile}-${champ}-${id}-${i}`,
          platform: 'la2',
          patch: '16.23',
          queue: 1700,
          duration: 900,
          hasTimeline: false,
        },
        [
          {
            championId: champ,
            role: 'ALL',
            win: i % 5 !== 0,
            runePage: 'x',
            keystone: 1,
            shards: '1,2,3',
            spells: '4,7',
            boots: 0,
            itemsFinal: [3031],
            enemyTags: [],
            startItems: null,
            first3: null,
            skillOrder: null,
            skillStart: null,
            augments: [id, id + 1],
            partner: 412,
          },
        ],
        { profiles: [profile] },
      );
    s.aggregateAll();
  };
  const cat = new Map<number, AugmentInfo>([
    [9001, { id: 9001, name: 'Mente de colmena', description: '', rarity: 'gold' }],
  ]);

  it('agrega solo uso (n) por aumento y campeón: el winrate no se calcula', () => {
    const s = store();
    seed(s, 'arena', 360, 20);
    const rows = s.stats(
      { patch: '16.23', championId: 360, role: 'ALL', profile: 'arena' },
      'augment',
    );
    expect(rows.map((r) => r.key).sort()).toEqual(['9001', '9002']);
    expect(rows[0]).toMatchObject({ games: 20, wins: 0 });
  });

  it('partidas exactas: cuenta matchId únicos (no filas ÷ 10) y no baja al podar', () => {
    const s = store();
    seed(s, 'mayhem', 360, 20); // 20 partidas con 1 participante cada una
    expect(s.matchCount('16.23', 'mayhem')).toBe(20);
    s.database().prepare('DELETE FROM meta_participants').run(); // poda de parches viejos
    expect(s.matchCount('16.23', 'mayhem')).toBe(20); // se recuerda el máximo
    const file = buildMetaFile(s, '16.23', 'mayhem', { minSample: 5 });
    expect(file.matches).toBe(20);
  });

  it('Arena: el archivo publicado no lleva victorias de ítems ni dúos', () => {
    const s = store();
    seed(s, 'arena', 360, 20);
    s.database()
      .prepare("UPDATE meta_agg SET wins = games WHERE category IN ('item','synergy')")
      .run();
    const rows = buildMetaFile(s, '16.23', 'arena', { minSample: 5 }).groups[0]!.rows;
    expect(rows.some((r) => r[0] === 'item')).toBe(true);
    expect(rows.filter((r) => r[0] === 'item' || r[0] === 'synergy').every((r) => r[4] === 0)).toBe(
      true,
    );
    expect(rows.find((r) => r[0] === 'total')![4]).toBeGreaterThan(0); // el campeón sí
  });

  it('el archivo publicado lleva los aumentos (esquema 3) y se importa igual', () => {
    const s = store();
    seed(s, 'mayhem', 360, 20);
    const file = buildMetaFile(s, '16.23', 'mayhem', { minSample: 5 });
    expect(file.schema).toBe(3);
    const rows = file.groups[0]!.rows.filter((r) => r[0] === 'augment');
    expect(rows.length).toBe(2);
    // Archivo público: ni una victoria en aumentos (aunque la base local vieja las tuviera).
    s.database().prepare("UPDATE meta_agg SET wins = games WHERE category = 'augment'").run();
    const again = buildMetaFile(s, '16.23', 'mayhem', { minSample: 5 });
    expect(again.groups[0]!.rows.filter((r) => r[0] === 'augment').every((r) => r[4] === 0)).toBe(
      true,
    );
    const pub = packMetaFile(file);
    const back = unpackMetaFile(pub.gz, pub.entry.sha256);
    const other = store();
    importMetaFile(other.database(), back);
    expect(
      other.stats({ patch: '16.23', championId: 360, role: 'ALL', profile: 'mayhem' }, 'augment'),
    ).toHaveLength(2);
    // Un perfil de la Grieta sigue en esquema 2 (las apps viejas lo leen igual).
    expect(buildMetaFile(s, '16.23', 'standard', { minSample: 5 }).schema).toBe(2);
  });

  it('servicio: el campeón con muestra, la tier list del modo sin muestra, y nada sin datos', () => {
    const s = store();
    seed(s, 'arena', 360, 30);
    seed(s, 'arena', 222, 2, 9003);
    const svc = new AugmentService(
      s,
      () => '16.23',
      () => cat,
    );
    const mine = svc.advice('arena', 360);
    expect(mine.source).toBe('champion');
    expect(mine.rows[0]).toMatchObject({ id: 9001, name: 'Mente de colmena', games: 30 });
    expect(mine.items[0]).toMatchObject({ id: 3031, games: 30 });
    expect(mine.partners[0]).toMatchObject({ championId: 412 });
    const fallback = svc.advice('arena', 222);
    expect(fallback.source).toBe('mode');
    expect(fallback.notice).toMatch(/tier list general/);
    expect(
      new AugmentService(
        store(),
        () => '16.23',
        () => cat,
      ).advice('mayhem', 360).source,
    ).toBe('none');
    expect(svc.advice('arena', 360).rows.some((r) => r.name === 'Aumento 9002')).toBe(true); // id fuera del catálogo
  });
});

describe('catálogo de aumentos', () => {
  const dirs: string[] = [];
  afterEach(() => dirs.splice(0).forEach((d) => fs.rmSync(d, { recursive: true, force: true })));

  it('acepta las dos formas del archivo y descarta lo que no entiende', () => {
    const a = parseCatalog({
      augments: [{ id: 1, name: 'Uno', desc: '<b>Hola</b> mundo', rarity: 2 }, { id: 'x' }, null],
    });
    expect(a).toEqual([{ id: 1, name: 'Uno', description: 'Hola mundo', rarity: 'prismatic' }]);
    const b = parseCatalog([{ id: 2, nameTRA: 'Dos', rarity: 'kGold' }]);
    expect(b[0]).toMatchObject({ id: 2, name: 'Dos', rarity: 'gold' });
    expect(parseCatalog('nada')).toEqual([]);
    // Formas reales de CommunityDragon (verificadas con los archivos publicados).
    const arena = parseCatalog({
      augments: [
        {
          apiName: 'WarmupRoutine',
          id: 93,
          name: 'Rutina de Calentamiento',
          rarity: 0,
          desc: 'Daño <b>+2%</b> hasta @MaxStacks@%.',
        },
        { apiName: 'GoHLamb', id: 359, name: 'Alivio del Cordero', rarity: 4 },
      ],
    });
    expect(arena[0]).toMatchObject({ id: 93, rarity: 'silver', description: 'Daño +2% hasta #%.' });
    expect(arena[1]?.rarity).toBe('silver');
    const cherry = parseCatalog([
      { id: 1205, augmentNameId: 'ARAM_ADAPt', nameTRA: 'Daño Habilidoso', rarity: 'kSilver' },
      { id: 7, nameTRA: 'Prisma', rarity: 'kPrismatic' },
      { id: 8, nameTRA: 'Evento', rarity: 'kEventChoice' },
    ]);
    expect(cherry.map((a) => a.rarity)).toEqual(['silver', 'prismatic', 'silver']);
  });

  it('baja, guarda la caché y sin red usa la caché', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aug-'));
    dirs.push(dir);
    const ok = (async () =>
      new Response(
        JSON.stringify({ augments: [{ id: 5, name: 'Cinco', rarity: 1 }] }),
      )) as unknown as typeof fetch;
    const c1 = new AugmentCatalog({ dataDir: dir, locale: 'es_MX', fetch: ok });
    await c1.refresh();
    expect(c1.get().get(5)?.name).toBe('Cinco');
    const down = (async () => {
      throw new Error('sin red');
    }) as unknown as typeof fetch;
    const c2 = new AugmentCatalog({
      dataDir: dir,
      locale: 'es_MX',
      fetch: down,
      now: () => Date.now() + 30 * 24 * 3600 * 1000,
    });
    await c2.refresh();
    expect(c2.get().get(5)?.name).toBe('Cinco');
  });
});

describe('Live API: aumentos si los informa', () => {
  const raw = (active: Record<string, unknown>) => ({
    activePlayer: {
      currentGold: 1,
      level: 1,
      riotId: 'Yo#1',
      summonerName: '',
      championStats: {},
      abilities: {},
      ...active,
    },
    allPlayers: [
      {
        championName: 'Samira',
        rawChampionName: 'game_character_displayname_Samira',
        riotId: 'Yo#1',
        team: 'ORDER',
        level: 1,
        position: '',
      },
    ],
    events: { Events: [] },
    gameData: { gameMode: 'CHERRY', gameTime: 10, mapNumber: 30 },
  });
  it('sin claves de aumentos: no inventa nada', () => {
    expect(parseAllGameData(raw({}))?.augments).toBeUndefined();
  });
  it('con claves de aumentos: elegidos y ofrecidos', () => {
    const s = parseAllGameData(
      raw({ augments: [{ id: 5 }, 6], augmentOptions: [{ id: 7 }, { id: 8 }, 9] }),
    );
    expect(s?.augments).toEqual({ chosen: [5, 6], offered: [7, 8, 9] });
  });
});
