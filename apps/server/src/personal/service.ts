import {
  PERSONAL,
  PERSONAL_PROFILE,
  personalBadge,
  weightedRate,
  type Champion,
  type ItemIndex,
  type MetaProfile,
  type PersonalBadge,
} from '@lolcoach/shared';
import type { MetaCategory, MetaStore } from '../meta/store';
import { participantRow } from '../meta/extract';
import { RiotAuthError } from '../riot/client';
import { patchOf, type RiotApi } from '../riot/endpoints';

/** Colas de MIS partidas: ranked solo/duo y flex. */
const QUEUES = [420, 440];

export interface PersonalOptions {
  store: MetaStore;
  /** El cliente de Riot (puede no haber: sin key ni acceso no se baja nada). */
  api: () => Pick<RiotApi, 'matchIds' | 'match' | 'timeline'> | undefined;
  items: () => ItemIndex | undefined;
  champions: () => ReadonlyMap<number, Champion> | undefined;
  /** Perfil de la meta con el que se compara. */
  profile: () => MetaProfile;
  currentPatch: () => string;
  log: { info(o: object, m?: string): void; warn(o: object, m?: string): void };
}

export interface PersonalRun {
  added: number;
  already: number;
  skipped: number;
}

/**
 * Build personal: baja MIS partidas ranked (match-v5 con mi PUUID), las guarda como un perfil aparte (`personal`, nunca se publica) y compara
 * cada opción con el promedio de la meta. Es incremental: se corta apenas aparece una partida ya guardada. Con la key de Riot o por el proxy.
 */
export class PersonalService {
  private busy = false;

  constructor(private readonly o: PersonalOptions) {}

  get running(): boolean {
    return this.busy;
  }

  /** Baja hasta `limit` partidas nuevas (las más recientes primero). */
  async collect(
    platform: Parameters<RiotApi['matchIds']>[0],
    puuid: string,
    limit: number = PERSONAL.defaultMatches,
    signal?: AbortSignal,
  ): Promise<PersonalRun> {
    const out: PersonalRun = { added: 0, already: 0, skipped: 0 };
    if (this.busy) return out;
    this.busy = true;
    try {
      const { store } = this.o;
      const api = this.o.api();
      if (!api) return out;
      const items = this.o.items();
      const champions = this.o.champions();
      if (!items || !champions) return out;
      const touched = new Map<string, { patch: string; championId: number; role: string }>();
      let seen = 0;
      for (const queue of QUEUES) {
        let start = 0;
        let stop = false;
        while (!stop && seen < limit) {
          const ids = await api.matchIds(platform, puuid, {
            queue,
            start,
            count: Math.min(100, limit - seen),
            priority: 9,
          });
          if (ids.length === 0) break;
          for (const id of ids) {
            if (signal?.aborted || seen >= limit) return out;
            seen++;
            const key = `me:${id}`;
            if (store.hasMatch(key)) {
              out.already++;
              stop = true; // lo más nuevo ya está: lo viejo también
              break;
            }
            const match = await api.match(platform, id);
            const mine = match?.info.participants.find((p) => p.puuid === puuid);
            if (!match || !mine || !mine.teamPosition || match.info.gameDuration < 300) {
              out.skipped++;
              continue;
            }
            const timeline = await api.timeline(platform, id).catch(() => null);
            const row = participantRow(match, mine, {
              champions,
              items,
              ...(timeline ? { timeline } : {}),
              tagsByTeam: new Map(),
            });
            const patch = patchOf(match.info.gameVersion);
            store.insertMatch(
              {
                matchId: key,
                platform,
                patch,
                queue: match.info.queueId,
                duration: match.info.gameDuration,
                hasTimeline: timeline !== null,
              },
              [row],
              { profiles: [PERSONAL_PROFILE], tier: '' },
            );
            touched.set(`${patch}|${row.championId}|${row.role}`, {
              patch,
              championId: row.championId,
              role: row.role,
            });
            out.added++;
          }
          start += ids.length;
          if (ids.length < 100) break;
        }
        if (signal?.aborted) break;
      }
      store.aggregateGroups(
        [...touched.values()].map((g) => ({ ...g, profile: PERSONAL_PROFILE as MetaProfile })),
      );
      this.o.log.info(out, 'Build personal: partidas al día');
      return out;
    } catch (err) {
      if (err instanceof RiotAuthError) throw err;
      this.o.log.warn({ err: String(err) }, 'Build personal: no pude bajar mis partidas');
      return out;
    } finally {
      this.busy = false;
    }
  }

  /** Mis campeones y roles con partidas, los más jugados primero. */
  champions() {
    return this.o.store.personalChampions();
  }

  /** Partidas mías guardadas. */
  total(): number {
    return this.o.store.countMatches(PERSONAL_PROFILE);
  }

  /** Mi winrate ponderado por recencia con una opción (`key`) de una categoría, para un campeón y rol. */
  private mine(category: MetaCategory, key: string, championId: number, role: string) {
    const { store } = this.o;
    const patches = store.patches(championId, role, PERSONAL_PROFILE);
    const rows = patches.map((patch) => {
      const s = store
        .stats({ patch, championId, role, profile: PERSONAL_PROFILE }, category)
        .find((x) => x.key === key);
      return { patch, games: s?.games ?? 0, wins: s ? Math.round(s.winrate * s.games) : 0 };
    });
    return weightedRate(rows);
  }

  /** El promedio de la meta con esa misma opción (parche vigente, o el más nuevo con datos). */
  private meta(category: MetaCategory, key: string, championId: number, role: string) {
    const profile = this.o.profile();
    const { store } = this.o;
    const patch = store.patches(championId, role, profile)[0] ?? this.o.currentPatch();
    const s = store
      .stats({ patch, championId, role, profile }, category)
      .find((x) => x.key === key);
    return s ? { games: s.games, winrate: s.winrate } : null;
  }

  /**
   * Insignias «Para vos» de un campeón y rol: la runa clave, los hechizos, el primer ítem y las botas con los que MÁS te va (con ≥ 10 partidas
   * y +5 puntos sobre el promedio de la meta). `name` traduce ids a nombres.
   */
  badges(
    championId: number,
    role: string,
    championName: string,
    name: {
      keystone: (id: number) => string;
      spells: (pair: string) => string;
      item: (id: number) => string;
    },
  ): PersonalBadge[] {
    const { store } = this.o;
    const out: PersonalBadge[] = [];
    const patches = store.patches(championId, role, PERSONAL_PROFILE);
    const best = (
      category: MetaCategory,
      label: (k: string) => string,
      kind: PersonalBadge['kind'],
      pick: (k: string) => string = (k) => k,
    ) => {
      const keys = new Set<string>();
      for (const patch of patches)
        for (const s of store.stats(
          { patch, championId, role, profile: PERSONAL_PROFILE },
          category,
        ))
          keys.add(s.key);
      let top: PersonalBadge | null = null;
      for (const key of keys) {
        const b = personalBadge({
          kind,
          key: pick(key),
          champion: championName,
          label: label(key),
          mine: this.mine(category, key, championId, role),
          meta: this.meta(category, key, championId, role),
        });
        if (b && (!top || b.diff > top.diff)) top = b;
      }
      if (top) out.push(top);
    };
    best('keystone', (k) => name.keystone(Number(k)), 'rune');
    best('spells', (k) => name.spells(k), 'spells');
    best('boots', (k) => name.item(Number(k)), 'boots');
    best(
      'core_step',
      (k) => name.item(Number(k.split(':')[1])),
      'item',
      (k) => k.split(':')[1]!,
    );
    return out;
  }

  /** ¿Tengo una insignia «Para vos» para este ítem como próximo paso? (tarjeta principal en partida). */
  itemBadge(
    championId: number,
    role: string,
    championName: string,
    itemId: number,
    itemName: string,
  ): PersonalBadge | null {
    const key = String(itemId);
    return personalBadge({
      kind: 'item',
      key,
      champion: championName,
      label: itemName,
      mine: this.mine('item', key, championId, role),
      meta: this.meta('item', key, championId, role),
    });
  }

  /** Mis opciones de un campeón y rol, para la pantalla «Mis estadísticas» (con la diferencia contra la meta). */
  table(championId: number, role: string) {
    const { store } = this.o;
    const patches = store.patches(championId, role, PERSONAL_PROFILE);
    const rowsFor = (category: MetaCategory, limit = 8) => {
      const keys = new Map<string, number>();
      for (const patch of patches)
        for (const s of store.stats(
          { patch, championId, role, profile: PERSONAL_PROFILE },
          category,
        ))
          keys.set(s.key, (keys.get(s.key) ?? 0) + s.games);
      return [...keys.entries()]
        .sort((a, b) => b[1] - a[1])
        .slice(0, limit)
        .map(([key]) => {
          const mine = this.mine(category, key, championId, role);
          const meta = this.meta(category, key, championId, role);
          return {
            key,
            games: mine.games,
            winrate: mine.winrate,
            metaWinrate: meta?.winrate ?? null,
            metaGames: meta?.games ?? 0,
            diff: mine.winrate !== null && meta ? mine.winrate - meta.winrate : null,
          };
        });
    };
    return {
      games: store.total({ patch: patches[0] ?? '', championId, role, profile: PERSONAL_PROFILE })
        .games,
      keystone: rowsFor('keystone'),
      spells: rowsFor('spells'),
      boots: rowsFor('boots'),
      core: rowsFor('core_step'),
      items: rowsFor('item', 12),
    };
  }
}
