/** Versiones de la app ("0.3.1"). Copia mínima de `@lolcoach/shared` (el proxy se despliega solo, sin el resto del monorepo). */
export function parseVersion(v: string): [number, number, number] | null {
  const m = /^v?(\d+)\.(\d+)\.(\d+)/.exec(v.trim());
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
}

export function compareVersions(a: string, b: string): number {
  const x = parseVersion(a) ?? [0, 0, 0];
  const y = parseVersion(b) ?? [0, 0, 0];
  for (let i = 0; i < 3; i++) if (x[i]! !== y[i]!) return x[i]! - y[i]!;
  return 0;
}

/**
 * Las apps hasta la 0.3.0 no mandan su versión (`X-Nahizu-Version`): si falta el encabezado se toma como 0.3.0, la última que no lo manda.
 * Así un mínimo mayor a 0.3.0 las frena y uno de 0.3.0 o menos las deja pasar.
 */
export const VERSION_WHEN_MISSING = '0.3.0';

export function belowMin(sent: string | null, min: string | undefined): boolean {
  if (!min || !parseVersion(min)) return false;
  return compareVersions(sent && parseVersion(sent) ? sent : VERSION_WHEN_MISSING, min) < 0;
}
