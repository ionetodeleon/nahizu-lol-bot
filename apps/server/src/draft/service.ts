import {
  draftAdvice,
  type ChampSelectState,
  type Champion,
  type DraftAdvice,
  type DraftInput,
  type MetaProfile,
  type PoolEntry,
  type ProfileData,
} from '@lolcoach/shared';
import type { MetaStore } from '../meta/store';
import type { StateStore } from '../state';

export interface DraftServiceOptions {
  state: StateStore;
  store: MetaStore;
  champions: () => ReadonlyArray<Champion>;
  currentPatch: () => string;
  profile: () => MetaProfile;
  /** Perfil del jugador (maestrías y partidas recientes) para armar el pool; puede tardar o no estar. */
  player: () => Promise<ProfileData | null>;
  minSample: number;
  log: { warn(o: object, m?: string): void };
}

const ROLE: Record<string, string> = {
  top: 'TOP',
  jungle: 'JUNGLE',
  middle: 'MIDDLE',
  bottom: 'BOTTOM',
  utility: 'UTILITY',
};
const PARTNER: Record<string, string> = {
  bottom: 'utility',
  utility: 'bottom',
  jungle: 'middle',
  middle: 'jungle',
};

/**
 * Coach de draft: en champ select sugiere bans y picks con puntajes explicables a partir de la meta (fuerza, emparejamientos, sinergias),
 * tu pool y la composición. Solo sugiere: nunca hace hover, ban ni pick.
 */
export class DraftService {
  private lastKey = '';
  private seq = 0;
  private poolCache: { at: number; pool: Map<number, PoolEntry> } | null = null;

  constructor(private readonly o: DraftServiceOptions) {}

  onChampSelect(cs: ChampSelectState | null): void {
    if (!cs || !cs.myPosition || cs.queueId === 450) {
      if (this.lastKey) this.publish(null);
      this.lastKey = '';
      return;
    }
    const key = JSON.stringify([
      cs.myPosition,
      cs.myChampionId,
      cs.myChampionLocked,
      cs.bans,
      cs.myTeam.map((p) => p.championId),
      cs.theirTeam.map((p) => p.championId),
      cs.laneOpponentChampionId,
    ]);
    if (key === this.lastKey) return;
    this.lastKey = key;
    const mine = ++this.seq;
    void this.compute(cs)
      .then((advice) => {
        if (mine === this.seq) this.publish(advice);
      })
      .catch((err) => this.o.log.warn({ err: String(err) }, 'Draft: no pude calcular'));
  }

  private publish(a: DraftAdvice | null): void {
    this.o.state.setDraft(a);
  }

  private async pool(): Promise<Map<number, PoolEntry>> {
    const c = this.poolCache;
    if (c && Date.now() - c.at < 120_000) return c.pool;
    const pool = new Map<number, PoolEntry>();
    const p = await this.o.player().catch(() => null);
    for (const m of p?.matches ?? []) {
      const e = pool.get(m.championId) ?? { games: 0, wins: 0, mastery: 0 };
      e.games++;
      if (m.win) e.wins++;
      pool.set(m.championId, e);
    }
    for (const m of p?.masteries ?? []) {
      const e = pool.get(m.championId) ?? { games: 0, wins: 0, mastery: 0 };
      e.mastery = m.points;
      pool.set(m.championId, e);
    }
    this.poolCache = { at: Date.now(), pool };
    return pool;
  }

  private async compute(cs: ChampSelectState): Promise<DraftAdvice | null> {
    const role = ROLE[cs.myPosition];
    if (!role) return null;
    const profile = this.o.profile();
    const patch = this.o.currentPatch();
    const usePatch =
      this.o.store.roleTable(patch, role, profile).length > 0
        ? patch
        : (this.o.store.latestPatchWithData(profile) ?? patch);
    const champs = new Map(this.o.champions().map((c) => [c.key, c]));
    const g = (championId: number) => ({ patch: usePatch, championId, role, profile });
    const partnerRole = PARTNER[cs.myPosition];
    const partner =
      cs.myTeam.find((p) => p.position === partnerRole && p.championId > 0)?.championId ?? null;
    const allies = cs.myTeam
      .filter((p) => !p.isLocalPlayer && p.championId > 0)
      .map((p) => p.championId);
    const enemies = cs.theirTeam.filter((p) => p.championId > 0).map((p) => p.championId);
    const input: DraftInput = {
      role: cs.myPosition,
      phase: cs.myChampionLocked
        ? 'locked'
        : cs.bans.length >= 6 || enemies.length > 0 || allies.length > 0
          ? 'pick'
          : 'ban',
      candidates: this.o.store.roleTable(usePatch, role, profile),
      matchup: (c, opp) => this.o.store.rate(g(c), 'matchup', String(opp)),
      synergy: (c, p) => this.o.store.rate(g(c), 'synergy', String(p)),
      pool: await this.pool(),
      allies,
      enemies,
      banned: cs.bans,
      laneOpponent: cs.laneOpponentChampionId,
      partner,
      champion: (id) => champs.get(id),
      minSample: this.o.minSample,
    };
    return draftAdvice(input);
  }
}
