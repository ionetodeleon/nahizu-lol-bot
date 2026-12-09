/** Correcciones manuales de rol (solo para mostrar): cellId → rol. Vacío = se usa lo inferido. */
export type RoleOverrides = Readonly<Record<number, string>>;

/** Rol que se muestra para una celda: la corrección manual si existe, si no el inferido. */
export function effectiveRole(
  cellId: number,
  inferred: string | undefined,
  overrides: RoleOverrides,
): string | undefined {
  return overrides[cellId] ?? inferred;
}

/**
 * Intercambia los roles mostrados de dos celdas (arrastrar una fila sobre otra, o ↑/↓).
 * Si ambas coinciden con lo inferido, la corrección se borra para no acumular basura.
 */
export function swapRoles(
  overrides: RoleOverrides,
  a: { cellId: number; role: string | undefined },
  b: { cellId: number; role: string | undefined },
  inferredOf: (cellId: number) => string | undefined,
): RoleOverrides {
  if (a.cellId === b.cellId || !a.role || !b.role) return overrides;
  const next: Record<number, string> = { ...overrides };
  const put = (cellId: number, role: string) => {
    if (inferredOf(cellId) === role) delete next[cellId];
    else next[cellId] = role;
  };
  put(a.cellId, b.role);
  put(b.cellId, a.role);
  return next;
}
