import { GameflowPhase } from '@lolcoach/shared';

/** Cualquier string desconocido de la LCU cae en `Unknown` (no rompe la UI). */
export function toGameflowPhase(value: unknown): GameflowPhase {
  const parsed = GameflowPhase.safeParse(value);
  return parsed.success ? parsed.data : 'Unknown';
}
