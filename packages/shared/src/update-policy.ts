/**
 * Reglas de las actualizaciones de la app (puras, para poder probarlas): cuándo revisar, cuántas líneas de novedades mostrar y cuándo una
 * versión instalada está por debajo del mínimo obligatorio.
 */

/** "0.3.1" → [0, 3, 1]. Acepta un `v` adelante y sufijos de pre-release ("0.4.0-beta.1" cuenta como 0.4.0). */
export function parseAppVersion(v: string): [number, number, number] | null {
  const m = /^v?(\d+)\.(\d+)\.(\d+)/.exec(v.trim());
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
}

/** <0 si a es menor que b, 0 si son iguales, >0 si a es mayor. Una versión ilegible se trata como 0.0.0. */
export function compareAppVersions(a: string, b: string): number {
  const x = parseAppVersion(a) ?? [0, 0, 0];
  const y = parseAppVersion(b) ?? [0, 0, 0];
  for (let i = 0; i < 3; i++) if (x[i]! !== y[i]!) return x[i]! - y[i]!;
  return 0;
}

/** ¿La versión instalada está por debajo de la mínima obligatoria? Sin mínimo (o ilegible) nunca bloquea. */
export function belowMinVersion(
  installed: string | null | undefined,
  min: string | null | undefined,
): boolean {
  if (!installed || !min || !parseAppVersion(min)) return false;
  return compareAppVersions(installed, min) < 0;
}

export const UPDATE_CHECK_INTERVAL_MS = 2 * 60 * 60 * 1000;

export interface CheckContext {
  now: number;
  /** Cuándo fue la última revisión (0 = nunca). */
  lastCheck: number;
  /** ¿Hay una partida en curso (cargando o jugando)? */
  inGame: boolean;
  /** Se salteó una revisión por estar en partida: toca hacerla apenas termine. */
  missedDuringGame: boolean;
  intervalMs?: number;
}

/**
 * Se revisa al abrir la app (`lastCheck = 0`) y cada 2 horas, pero NUNCA en medio de una partida: si toca y se está jugando, se anota y se hace
 * apenas termina.
 */
export function shouldCheckNow(c: CheckContext): boolean {
  if (c.inGame) return false;
  if (c.missedDuringGame || c.lastCheck === 0) return true;
  return c.now - c.lastCheck >= (c.intervalMs ?? UPDATE_CHECK_INTERVAL_MS);
}

/** Las novedades del release en pocas líneas: sin títulos ni viñetas de markdown, sin vacías, y con el aviso legal/SmartScreen fuera. */
export function shortNotes(notes: string | null | undefined, maxLines = 3): string[] {
  const skip = /smartscreen|no está respaldado por riot|no está firmada/i;
  // Lo que está debajo de una línea `---` es el pie fijo del release (instalación, aviso legal): no son novedades.
  const body = (notes ?? '').split(/\r?\n\s*-{3,}\s*(?:\r?\n|$)/)[0] ?? '';
  return body
    .split(/\r?\n/)
    .map((l) =>
      l
        .replace(/^\s{0,3}#{1,6}\s*/, '')
        .replace(/^\s*[-*•]\s+/, '')
        .replace(/\*\*(.+?)\*\*/g, '$1')
        .replace(/`([^`]+)`/g, '$1')
        .trim(),
    )
    .filter((l) => l.length > 0 && !skip.test(l))
    .slice(0, maxLines)
    .map((l) => (l.length > 140 ? `${l.slice(0, 137)}…` : l));
}
