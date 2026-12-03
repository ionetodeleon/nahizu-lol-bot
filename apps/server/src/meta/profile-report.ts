/** Conteos por perfil (estándar, alto elo, ARAM, Caos, URF, Arena): partidas, campeones cubiertos y cuántos alcanzan la muestra mínima. */
import { META_PROFILES, type MetaProfile } from '@lolcoach/shared';
import type { MetaStore } from './store';

export interface ProfileReport {
  profile: MetaProfile;
  /** Partidas guardadas del perfil (todos los parches). */
  matches: number;
  /** Del parche pedido: campeones distintos con alguna partida / combinaciones campeón+rol con la muestra mínima. */
  championsSeen: number;
  groupsWithSample: number;
  championsWithSample: number;
  /** Jugadores semilla vistos en partidas del modo (solo modos). */
  seeds: number;
}

export function profileReport(store: MetaStore, patch: string, minSample: number): ProfileReport[] {
  const db = store.database();
  const seeds = new Map(store.modeSeedCounts().map((s) => [s.mode, s.seeds]));
  return META_PROFILES.map((profile) => {
    const rows = db
      .prepare(
        "SELECT champion_id AS c, games FROM meta_agg WHERE patch = ? AND profile = ? AND category = 'total'",
      )
      .all(patch, profile) as Array<{ c: number; games: number }>;
    const ok = rows.filter((r) => r.games >= minSample);
    return {
      profile,
      matches: store.countMatches(profile),
      championsSeen: new Set(rows.map((r) => r.c)).size,
      groupsWithSample: ok.length,
      championsWithSample: new Set(ok.map((r) => r.c)).size,
      seeds: seeds.get(profile) ?? 0,
    };
  });
}

export function formatProfileReport(
  rep: ProfileReport[],
  nameOf: (p: MetaProfile) => string,
): string[] {
  return rep.map(
    (r) =>
      `  ${nameOf(r.profile).padEnd(14)} ${String(r.matches).padStart(7)} partidas · ${r.championsSeen} campeones vistos · ${r.championsWithSample} con muestra (${r.groupsWithSample} combinaciones)${r.seeds > 0 ? ` · ${r.seeds} jugadores semilla` : ''}${r.groupsWithSample === 0 ? ' · NO se publica (sin muestra suficiente)' : ''}`,
  );
}
