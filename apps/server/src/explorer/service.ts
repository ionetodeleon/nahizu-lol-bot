import type { MetaCategory, MetaStore } from '../meta/store';
import type { MetaProfile } from '@lolcoach/shared';
import type { MetaStat } from '../meta/stats';

export interface ExplorerRow {
  key: string;
  games: number;
  wins: number;
  winrate: number;
  /** Parte de las partidas del campeón (pickrate de esa opción). */
  share: number;
  reliable: boolean;
}

export interface TierRow {
  championId: number;
  role: string;
  games: number;
  winrate: number;
  /** Parte de las partidas del rol que juega este campeón (uso en el rol). */
  share: number;
}

const row = (s: MetaStat): ExplorerRow => ({
  key: s.key,
  games: s.games,
  wins: s.wins,
  winrate: s.winrate,
  share: s.pickrate,
  reliable: s.reliable,
});

/** Datos del explorador de campeones: tier list por rol y detalle de un campeón, todo de la meta que ya está en la base (funciona sin internet). */
export class ChampionExplorer {
  constructor(
    private readonly store: MetaStore,
    private readonly currentPatch: () => string,
  ) {}

  /** Parche con datos del perfil: el vigente o el más nuevo que tenga. */
  private patchFor(profile: MetaProfile): string {
    const cur = this.currentPatch();
    return this.store.roleTotals(cur, profile).length > 0
      ? cur
      : (this.store.latestPatchWithData(profile) ?? cur);
  }

  /** Perfiles con datos (para mostrar solo los que sirven). */
  profiles(): Array<{ profile: MetaProfile; patch: string; games: number }> {
    const out: Array<{ profile: MetaProfile; patch: string; games: number }> = [];
    for (const profile of ['standard', 'high_elo', 'aram', 'mayhem', 'urf'] as const) {
      const patch = this.patchFor(profile);
      const rows = this.store.roleTotals(patch, profile);
      if (rows.length > 0)
        out.push({ profile, patch, games: rows.reduce((a, r) => a + r.games, 0) });
    }
    return out;
  }

  /** Tier list: todos los campeones con muestra mínima, de cualquier rol o de uno, con winrate y uso en el rol. */
  tierList(profile: MetaProfile, role: string | null): { patch: string; rows: TierRow[] } {
    const patch = this.patchFor(profile);
    const all = this.store.roleTotals(patch, profile);
    const perRole = new Map<string, number>();
    for (const r of all) perRole.set(r.role, (perRole.get(r.role) ?? 0) + r.games);
    const min = this.store.opts.minSample;
    const rows = all
      .filter((r) => r.games >= min && (!role || r.role === role))
      .map((r) => ({
        championId: r.championId,
        role: r.role,
        games: r.games,
        winrate: r.games > 0 ? r.wins / r.games : 0,
        share: r.games / Math.max(1, perRole.get(r.role) ?? 1),
      }))
      .sort((a, b) => b.winrate - a.winrate);
    return { patch, rows };
  }

  /** Detalle de un campeón: runas, hechizos, iniciales, core, botas, ranuras 4–6, habilidades y emparejamientos. */
  detail(championId: number, role: string, profile: MetaProfile) {
    const patch = this.store.patches(championId, role, profile)[0] ?? this.patchFor(profile);
    const g = { patch, championId, role, profile };
    const total = this.store.total(g);
    const top = (c: MetaCategory, limit: number, ctx = '') =>
      this.store.stats(g, c, { limit, ctx }).map(row);
    const slots = [4, 5, 6].map((slot) => ({
      slot,
      options: this.store
        .stats(g, 'slot_item')
        .filter((s) => s.key.startsWith(`${slot}:`))
        .slice(0, 6)
        .map((s) => ({ ...row(s), key: s.key.split(':')[1]! })),
    }));
    const matchups = this.store
      .stats(g, 'matchup')
      .filter((s) => s.games >= Math.max(10, this.store.opts.minSample / 2))
      .map(row);
    const byWr = [...matchups].sort((a, b) => b.winrate - a.winrate);
    return {
      patch,
      profile,
      role,
      games: total.games,
      winrate: total.games > 0 ? total.wins / total.games : 0,
      runePages: top('rune_page', 5),
      keystone: top('keystone', 4),
      spells: top('spells', 3),
      startItems: top('start_items', 3),
      core: this.store
        .stats(g, 'core_step')
        .map((s) => ({ ...row(s), step: Number(s.key.split(':')[0]), key: s.key.split(':')[1]! }))
        .sort((a, b) => a.step - b.step || b.games - a.games)
        .filter((s, i, all) => all.findIndex((x) => x.step === s.step) === i),
      boots: top('boots', 3),
      slots,
      skillOrder: top('skill_order', 3),
      bestMatchups: byWr.slice(0, 5),
      worstMatchups: byWr.slice(-5).reverse(),
    };
  }
}
