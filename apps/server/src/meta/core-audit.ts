import { compareCore, type Champion, type MetaProfile } from '@lolcoach/shared';
import type { MetaStore } from './store';

/**
 * Chequeo automático del core: para los campeones más jugados compara el core que usa la app (elegido por win rate entre los frecuentes)
 * con el MÁS COMPRADO de la meta (la moda ítem por ítem, como lo muestran MetaSRC y similares) y avisa cuando difiere o cuando falta muestra.
 */
export interface CoreAuditRow {
  championId: number;
  champion: string;
  role: string;
  profile: MetaProfile;
  games: number;
  /** Core que usa la app (vacío si cae a la plantilla). */
  appCore: number[];
  appSource: 'meta' | 'plantilla';
  /** Core más comprado de la meta. */
  popularCore: number[];
  issue: 'sin_muestra' | 'difiere_de_lo_mas_comprado' | 'fuera_de_la_plantilla' | null;
}

export const ISSUE_TEXT: Record<NonNullable<CoreAuditRow['issue']>, string> = {
  sin_muestra: 'sin muestra suficiente: usa la plantilla',
  difiere_de_lo_mas_comprado: 'el core difiere del más comprado',
  fuera_de_la_plantilla: 'el core de la meta no está en la plantilla del arquetipo',
};

export function auditCores(o: {
  store: MetaStore;
  patch: string;
  profile?: MetaProfile;
  top?: number;
  champions: ReadonlyMap<number, Champion>;
}): CoreAuditRow[] {
  const profile = o.profile ?? 'standard';
  return o.store.topGroups(o.patch, profile, o.top ?? 30).map((g) => {
    const grp = { patch: o.patch, championId: g.championId, role: g.role, profile };
    const champion = o.champions.get(g.championId);
    const core = o.store.coreSlots(grp);
    const popular = o.store.popularCore(grp);
    const reliable = !!core?.reliable;
    const appCore = reliable && core ? core.ids : [];
    let issue: CoreAuditRow['issue'] = null;
    if (!reliable) issue = 'sin_muestra';
    else if (popular.some((id, k) => id !== appCore[k])) issue = 'difiere_de_lo_mas_comprado';
    else if (compareCore(champion, appCore).matches === 0) issue = 'fuera_de_la_plantilla';
    return {
      championId: g.championId,
      champion: champion?.name ?? String(g.championId),
      role: g.role,
      profile,
      games: g.games,
      appCore,
      appSource: reliable ? 'meta' : 'plantilla',
      popularCore: popular,
      issue,
    };
  });
}
