import type { Champion } from './ddragon';

/** Los cinco roles de la Grieta (mismos nombres que usan la LCU y la Live API). */
export const ROLES = ['top', 'jungle', 'middle', 'bottom', 'utility'] as const;
export type Role = (typeof ROLES)[number];

/** Probabilidad de que un campeón se juegue en cada rol (suma 1). */
export type RoleDistribution = Partial<Record<Role, number>>;

/** Roles con menos de esta fracción de las partidas del campeón se ignoran (ni se muestran ni se agregan). */
export const MIN_ROLE_SHARE = 0.05;

/** Quita los roles minoritarios y renormaliza. Si todo quedara fuera, deja el más jugado. */
export function pruneRoles(dist: RoleDistribution, minShare = MIN_ROLE_SHARE): RoleDistribution {
  const entries = ROLES.map((r) => [r, dist[r] ?? 0] as const).filter(([, p]) => p > 0);
  const total = entries.reduce((a, [, p]) => a + p, 0);
  if (total <= 0) return {};
  const kept = entries.filter(([, p]) => p / total >= minShare);
  const use = kept.length > 0 ? kept : [entries.sort((a, b) => b[1] - a[1])[0]!];
  const sum = use.reduce((a, [, p]) => a + p, 0);
  return Object.fromEntries(use.map(([r, p]) => [r, p / sum]));
}

/** Convierte conteos de partidas por rol (de la meta, en mayúsculas de Riot) en una distribución podada. */
export function distributionFromCounts(counts: Record<string, number>): RoleDistribution {
  const dist: RoleDistribution = {};
  for (const [k, n] of Object.entries(counts)) {
    const role = (
      {
        TOP: 'top',
        JUNGLE: 'jungle',
        MIDDLE: 'middle',
        BOTTOM: 'bottom',
        UTILITY: 'utility',
      } as const
    )[k.toUpperCase() as 'TOP'];
    if (role && n > 0) dist[role] = (dist[role] ?? 0) + n;
  }
  return pruneRoles(dist);
}

/**
 * Distribución aproximada por clases de Data Dragon, para cuando no hay datos de la meta de ese campeón.
 * Es una aproximación honesta (por eso la UI muestra "≈ Rol" con porcentaje), no una verdad.
 */
export function fallbackRoleDistribution(champion: Champion | undefined): RoleDistribution {
  if (!champion) return { top: 0.2, jungle: 0.2, middle: 0.2, bottom: 0.2, utility: 0.2 };
  const t = new Set(champion.tags);
  const has = (x: string) => t.has(x);
  const primary = champion.tags[0];
  let d: RoleDistribution;
  if (has('Marksman') && !has('Support')) d = { bottom: 0.85, middle: 0.1, top: 0.05 };
  else if (has('Support') && has('Mage')) d = { utility: 0.55, middle: 0.35, bottom: 0.1 };
  else if (has('Support') && has('Tank')) d = { utility: 0.85, top: 0.1, jungle: 0.05 };
  else if (has('Support')) d = { utility: 0.92, middle: 0.04, bottom: 0.04 };
  else if (primary === 'Tank' || (has('Tank') && has('Fighter')))
    d = { top: 0.45, jungle: 0.35, utility: 0.2 };
  else if (has('Assassin')) d = { middle: 0.5, jungle: 0.35, top: 0.15 };
  else if (has('Mage')) d = { middle: 0.7, bottom: 0.1, utility: 0.12, top: 0.08 };
  else if (has('Fighter')) d = { top: 0.55, jungle: 0.3, middle: 0.15 };
  else d = { top: 0.2, jungle: 0.2, middle: 0.2, bottom: 0.2, utility: 0.2 };
  return pruneRoles(d);
}

export interface RoleSlot {
  /** Identifica al enemigo en la entrada (por ejemplo su `cellId`). */
  key: number;
  championId: number;
  /** Rol ya asignado por la LCU (blind/draft con posición visible): se respeta. */
  assigned?: Role | undefined;
}

export interface InferredRole {
  key: number;
  championId: number;
  role: Role;
  /** Probabilidad (0–1) de que sea ESE rol, sumando todas las asignaciones posibles (no solo la mejor). */
  confidence: number;
  /** Otros roles posibles, de mayor a menor. */
  alternatives: Array<{ role: Role; confidence: number }>;
  /** `true` si la posición vino de la LCU (no es inferencia). */
  known: boolean;
}

const EPS = 0.002;

/**
 * Asigna un rol distinto a cada enemigo maximizando el producto de probabilidades (equivale a la asignación óptima 5×5).
 * Con 5 campeones hay como mucho 120 asignaciones: se enumeran todas y de ahí salen también las probabilidades marginales
 * (confianza), que reflejan los flex picks (un campeón que puede ir a dos roles baja la confianza de ambos).
 */
export function inferRoles(
  slots: readonly RoleSlot[],
  distributionOf: (championId: number) => RoleDistribution,
): InferredRole[] {
  const dist = slots.map((s) => distributionOf(s.championId));
  const p = (i: number, r: Role): number => {
    const s = slots[i]!;
    if (s.assigned) return s.assigned === r ? 1 : 0;
    return Math.max(dist[i]![r] ?? 0, EPS);
  };
  const n = slots.length;
  const total = new Map<string, number>(); // `${i}:${role}` → peso acumulado
  let best: { w: number; roles: Role[] } | null = null;
  let sumW = 0;
  const used = new Set<Role>();
  const cur: Role[] = [];
  const walk = (i: number, w: number) => {
    if (i === n) {
      sumW += w;
      cur.forEach((r, k) => total.set(`${k}:${r}`, (total.get(`${k}:${r}`) ?? 0) + w));
      if (!best || w > best.w) best = { w, roles: [...cur] };
      return;
    }
    for (const r of ROLES) {
      if (used.has(r)) continue;
      const q = p(i, r);
      if (q <= 0) continue;
      used.add(r);
      cur.push(r);
      walk(i + 1, w * q);
      cur.pop();
      used.delete(r);
    }
  };
  walk(0, 1);
  if (!best || sumW <= 0) return [];
  const chosen = (best as { roles: Role[] }).roles;
  return slots.map((s, i) => {
    const marginal = (r: Role) => (total.get(`${i}:${r}`) ?? 0) / sumW;
    const role = chosen[i]!;
    return {
      key: s.key,
      championId: s.championId,
      role,
      confidence: Math.round(marginal(role) * 100) / 100,
      alternatives: ROLES.filter((r) => r !== role)
        .map((r) => ({ role: r, confidence: Math.round(marginal(r) * 100) / 100 }))
        .filter((a) => a.confidence >= MIN_ROLE_SHARE)
        .sort((a, b) => b.confidence - a.confidence),
      known: !!s.assigned,
    };
  });
}

export interface LaneOpponent {
  championId: number;
  role: Role;
  confidence: number;
  known: boolean;
}

/**
 * Rivales de línea para tu rol: en el resto, el enemigo inferido en tu mismo rol; en la línea inferior, el ADC y el soporte enemigos
 * (se juega 2 contra 2). Ordenados con el rival directo primero.
 */
export function laneOpponents(myRole: string, inferred: readonly InferredRole[]): LaneOpponent[] {
  const roles: Role[] =
    myRole === 'bottom'
      ? ['bottom', 'utility']
      : myRole === 'utility'
        ? ['utility', 'bottom']
        : ROLES.includes(myRole as Role)
          ? [myRole as Role]
          : [];
  return roles.flatMap((r) => {
    const e = inferred.find((x) => x.role === r);
    return e
      ? [{ championId: e.championId, role: e.role, confidence: e.confidence, known: e.known }]
      : [];
  });
}
