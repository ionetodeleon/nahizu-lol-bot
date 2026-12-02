import type { MapSide, MetaProfile, RouteStat } from '@lolcoach/shared';
import type { MetaStore } from '../meta/store';

/** Rutas de apertura de un campeón de jungla por lado del mapa, con su muestra (`n`), winrate y el minuto típico del primer gank o cangrejo. */
export class JungleRoutes {
  constructor(
    private readonly store: MetaStore,
    private readonly currentPatch: () => string,
  ) {}

  routes(championId: number, side: MapSide | null, profile: MetaProfile = 'standard') {
    const role = 'JUNGLE';
    const patch = this.store.patches(championId, role, profile)[0] ?? this.currentPatch();
    const g = { patch, championId, role, profile };
    const min = Math.max(10, Math.ceil(this.store.opts.minSample / 3));
    const total = this.store.total(g);
    if (total.games < this.store.opts.minSample)
      return { patch, games: total.games, routes: [] as RouteStat[] };
    const firstRows = this.store.ctxRows(g, 'jg_first');
    const routes: RouteStat[] = this.store
      .stats(g, 'jg_route')
      .filter((s) => s.games >= min)
      .map((s) => {
        const [sd, path] = s.key.split(':') as [MapSide, string];
        // Mediana ponderada del minuto del primer gank/cangrejo de esa ruta.
        const mins = firstRows
          .filter((r) => r.key === s.key)
          .map((r) => ({ m: Number(r.ctx), n: r.games }))
          .filter((r) => Number.isFinite(r.m))
          .sort((a, b) => a.m - b.m);
        const all = mins.reduce((a, r) => a + r.n, 0);
        let acc = 0;
        let median: number | null = null;
        for (const r of mins) {
          acc += r.n;
          if (acc >= all / 2) {
            median = r.m;
            break;
          }
        }
        return {
          side: sd,
          route: (path ?? '').split('>'),
          games: s.games,
          wins: s.wins,
          winrate: s.winrate,
          firstMin: all >= 5 ? median : null,
        };
      })
      .filter((r) => (side ? r.side === side : true))
      .sort((a, b) => b.games - a.games)
      .slice(0, 3);
    return { patch, games: total.games, routes };
  }
}
