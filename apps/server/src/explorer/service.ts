import type { MetaCategory, MetaStore } from '../meta/store';
import { tierLetters, type MetaProfile, type TierLetter } from '@lolcoach/shared';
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
  /** Ban rate del campeón en el parche (todas las partidas de clasificatoria); `null` si todavía no hay bans guardados. */
  banRate: number | null;
  /** Letra de tier (S+ a C) dentro de su rol; `null` si hay pocos campeones para repartir letras. */
  tier: TierLetter | null;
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
  tierList(
    profile: MetaProfile,
    role: string | null,
  ): { patch: string; rows: TierRow[]; usedBans: boolean; banMatches: number } {
    const patch = this.patchFor(profile);
    const all = this.store.roleTotals(patch, profile);
    const perRole = new Map<string, number>();
    for (const r of all) perRole.set(r.role, (perRole.get(r.role) ?? 0) + r.games);
    const min = this.store.opts.minSample;
    const bans = this.store.banRates(patch, profile);
    const base = all
      .filter((r) => r.games >= min)
      .map((r) => ({
        championId: r.championId,
        role: r.role,
        games: r.games,
        wins: r.wins,
        winrate: r.games > 0 ? r.wins / r.games : 0,
        share: r.games / Math.max(1, perRole.get(r.role) ?? 1),
        banRate: bans ? (bans.rates.get(r.championId) ?? 0) : null,
      }));
    // Las letras se reparten dentro de cada rol (el pick rate es la parte del rol), aunque después se filtre por uno.
    const tiers = new Map<string, TierLetter>();
    let usedBans = false;
    for (const rl of new Set(base.map((r) => r.role))) {
      const res = tierLetters(
        base
          .filter((r) => r.role === rl)
          .map((r) => ({
            key: `${r.championId}`,
            games: r.games,
            wins: r.wins,
            pickRate: r.share,
            banRate: r.banRate,
          })),
      );
      usedBans ||= res.usedBans;
      for (const [k, v] of res.tiers) tiers.set(`${rl}:${k}`, v.letter);
    }
    const rows: TierRow[] = base
      .filter((r) => !role || r.role === role)
      .map(({ wins: _w, ...r }) => ({
        ...r,
        tier: tiers.get(`${r.role}:${r.championId}`) ?? null,
      }))
      .sort((a, b) => b.winrate - a.winrate);
    return { patch, rows, usedBans, banMatches: bans?.matches ?? 0 };
  }

  /** Detalle de un campeón: runas, hechizos, iniciales, core, botas, ranuras 4–6, habilidades y emparejamientos. */
  /**
   * Cara a cara: cómo le va a `championId` (en `role`) contra cada campeón rival de la lista, de la meta guardada (`matchup`).
   * `games: 0` = sin datos de ese enfrentamiento. `reliable` = muestra suficiente; si no, la pantalla avisa que es chica.
   */
  matchupsVs(championId: number, role: string, opponents: number[], profile: MetaProfile) {
    const patch = this.store.patches(championId, role, profile)[0] ?? this.patchFor(profile);
    const all = this.store.stats({ patch, championId, role, profile }, 'matchup');
    return {
      patch,
      minSample: this.store.opts.minSample,
      rows: opponents.map((opponentId) => {
        const s = all.find((x) => x.key === String(opponentId));
        return s
          ? { opponentId, games: s.games, winrate: s.winrate, reliable: s.reliable }
          : { opponentId, games: 0, winrate: 0, reliable: false };
      }),
    };
  }

  detail(championId: number, role: string, profile: MetaProfile) {
    const patch = this.store.patches(championId, role, profile)[0] ?? this.patchFor(profile);
    const g = { patch, championId, role, profile };
    const total = this.store.total(g);
    const top = (c: MetaCategory, limit: number, ctx = '') =>
      this.store.stats(g, c, { limit, ctx, onlyReliable: true }).map(row);
    const slots = [4, 5, 6].map((slot) => ({
      slot,
      options: this.store
        .stats(g, 'slot_item', { onlyReliable: true })
        .filter((s) => s.key.startsWith(`${slot}:`))
        .slice(0, 6)
        .map((s) => ({ ...row(s), key: s.key.split(':')[1]! })),
    }));
    const matchups = this.store
      .stats(g, 'matchup')
      .filter((s) => s.games >= Math.max(10, this.store.opts.minSample / 2))
      .map(row);
    const byWr = [...matchups].sort((a, b) => b.winrate - a.winrate);
    const tl = this.tierList(profile, role);
    const mine = tl.rows.find((r) => r.championId === championId);
    return {
      patch,
      profile,
      role,
      tier: mine?.tier ?? null,
      banRate: mine?.banRate ?? null,
      usedBans: tl.usedBans,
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
