import { META_PROFILES, PROFILE_NAME, type MetaProfile } from '@lolcoach/shared';
import type { MetaStore } from './store';

export interface CoverageRow {
  championId: number;
  role: string;
  games: number;
}

export interface ProfileCoverage {
  profile: MetaProfile;
  patch: string;
  minSample: number;
  /** Combinaciones campeón + rol con alguna partida. */
  total: number;
  /** Las que llegan a la muestra mínima. */
  enough: number;
  /** Todas, de más a menos partidas (desempate por nombre). */
  rows: CoverageRow[];
  /** Campeones del juego sin ninguna partida en este perfil. */
  championsWithoutData: number;
}

/** Cobertura de la meta de un parche, separada por perfil: cuántos campeón + rol alcanzan la muestra mínima. */
export function coverage(
  store: MetaStore,
  patch: string,
  minSample: number,
  championIds: readonly number[],
  nameOf: (id: number) => string,
): ProfileCoverage[] {
  return META_PROFILES.map((profile) => {
    const rows = store
      .totals(patch, profile)
      .sort(
        (a, b) =>
          b.games - a.games ||
          nameOf(a.championId).localeCompare(nameOf(b.championId)) ||
          a.role.localeCompare(b.role),
      );
    const seen = new Set(rows.map((r) => r.championId));
    return {
      profile,
      patch,
      minSample,
      total: rows.length,
      enough: rows.filter((r) => r.games >= minSample).length,
      rows,
      championsWithoutData: championIds.filter((id) => !seen.has(id)).length,
    };
  });
}

export interface FormatOptions {
  /** Lista todo (también los que sí llegan). */
  all?: boolean;
  /** Cuántos de los que NO llegan se listan por defecto. */
  limit?: number;
  nameOf: (id: number) => string;
}

const pct = (a: number, b: number) => (b === 0 ? '0 %' : `${Math.round((a / b) * 100)} %`);

/** Resumen de cobertura en texto (una sección por perfil). */
export function formatCoverage(cov: ProfileCoverage[], o: FormatOptions): string {
  const limit = o.limit ?? 25;
  const byProfile = new Map(cov.map((c) => [c.profile, c]));
  const lines: string[] = [];
  for (const c of cov) {
    const below = c.rows.filter((r) => r.games < c.minSample);
    lines.push(
      `\nCobertura — ${PROFILE_NAME[c.profile]} (parche ${c.patch}, muestra mínima ${c.minSample})`,
    );
    lines.push(
      `  ${c.enough} de ${c.total} campeón+rol con muestra suficiente (${pct(c.enough, c.total)}) · ${below.length} no llegan · ${c.championsWithoutData} campeones sin ninguna partida`,
    );
    const shown = o.all ? c.rows : below.slice(0, limit);
    if (shown.length > 0)
      lines.push(
        o.all
          ? '  Todos (de más a menos partidas):'
          : '  Los que no llegan (los más cerca primero):',
      );
    for (const r of shown) {
      const ok = r.games >= c.minSample;
      // Si el estándar no llega, ¿la app usaría el alto elo como respaldo?
      const other =
        c.profile === 'standard'
          ? byProfile
              .get('high_elo')
              ?.rows.find((x) => x.championId === r.championId && x.role === r.role)
          : undefined;
      const backup =
        !ok && c.profile === 'standard' && other && other.games >= c.minSample
          ? ` → respaldo: ${PROFILE_NAME.high_elo} (n=${other.games})`
          : '';
      lines.push(
        `    ${o.nameOf(r.championId).padEnd(16)} ${r.role.padEnd(8)} n=${String(r.games).padStart(5)} ${ok ? '✓' : `· faltan ${c.minSample - r.games}`}${backup}`,
      );
    }
    if (!o.all && below.length > shown.length)
      lines.push(`    … y ${below.length - shown.length} más (--all para listar todo)`);
  }
  return lines.join('\n');
}

/** Un campeón: cada rol, en cada perfil, y qué usaría la app. */
export function formatChampion(
  cov: ProfileCoverage[],
  championId: number,
  o: { nameOf: (id: number) => string },
): string {
  const roles = [
    ...new Set(
      cov.flatMap((c) => c.rows.filter((r) => r.championId === championId).map((r) => r.role)),
    ),
  ];
  const lines = [
    `\n${o.nameOf(championId)} — parche ${cov[0]?.patch ?? '?'} (muestra mínima ${cov[0]?.minSample ?? '?'})`,
  ];
  if (roles.length === 0) {
    lines.push('  Sin ninguna partida en ningún perfil.');
    return lines.join('\n');
  }
  for (const role of roles) {
    const n = (p: MetaProfile) =>
      cov
        .find((c) => c.profile === p)
        ?.rows.find((r) => r.championId === championId && r.role === role)?.games ?? 0;
    const min = cov[0]!.minSample;
    const std = n('standard');
    const hi = n('high_elo');
    const uses =
      std >= min
        ? PROFILE_NAME.standard
        : hi >= min
          ? `${PROFILE_NAME.high_elo} (respaldo: al estándar le faltan ${min - std})`
          : 'solo la heurística (ninguno llega)';
    lines.push(
      `  ${role.padEnd(8)} ${PROFILE_NAME.standard}: n=${std} ${std >= min ? '✓' : '·'}   ${PROFILE_NAME.high_elo}: n=${hi} ${hi >= min ? '✓' : '·'}   → la app usa: ${uses}`,
    );
  }
  return lines.join('\n');
}
