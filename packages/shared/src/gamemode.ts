import { profileForLiveMode, type ModeProfile } from './meta-profile';

/** Modos de juego tal como los reporta la Live API (`gameData.gameMode`). */
const LABELS: Readonly<Record<string, string>> = {
  CLASSIC: 'Grieta del Invocador',
  PRACTICETOOL: 'Herramienta de práctica',
  ARAM: 'ARAM',
  URF: 'URF',
  ARURF: 'ARURF',
  CHERRY: 'Arena',
  STRAWBERRY: 'Swarm',
  TUTORIAL: 'Tutorial',
  TUTORIAL_MODULE_1: 'Tutorial',
  TUTORIAL_MODULE_2: 'Tutorial',
  TUTORIAL_MODULE_3: 'Tutorial',
  ONEFORALL: 'Uno para todos',
  NEXUSBLITZ: 'Nexus Blitz',
  ULTBOOK: 'Libro de hechizos definitivo',
  DOOMBOTSTEEMO: 'Bots del destino',
  KIWI: 'ARAM: Caos',
};

export function gameModeLabel(mode: string): string {
  return LABELS[mode] ?? mode;
}

export const isPracticeTool = (mode: string): boolean => mode === 'PRACTICETOOL';

export const isArena = (mode: string): boolean => mode === 'CHERRY';

/** Aviso cuando el modo tiene meta propia pero no hay muestra de este campeón. */
export const NO_MODE_DATA_NOTICE = 'Build de la Grieta (no hay datos de este modo)';

/**
 * Qué meta corresponde al modo: la propia (ARAM, ARAM Caos, URF) o la de la Grieta con un aviso (Arena todavía no tiene meta propia;
 * en la herramienta de práctica se muestra la de la Grieta tal cual).
 */
export function modeAdvice(mode: string): { own: ModeProfile | null; notice: string | null } {
  const own = profileForLiveMode(mode);
  if (own) return { own, notice: null };
  if (isArena(mode))
    return {
      own: null,
      notice: 'Arena: te muestro la build de la Grieta (todavía sin datos de Arena).',
    };
  if (isPracticeTool(mode))
    return { own: null, notice: 'Herramienta de práctica: build de la Grieta.' };
  return { own: null, notice: null };
}

/** Modos con recomendaciones: la Grieta, ARAM/Caos/URF (meta propia o la de la Grieta como respaldo), Arena y la herramienta de práctica (build de la Grieta). */
export function supportsRecommendations(mode: string, mapNumber: number): boolean {
  if (mode === 'CLASSIC') return mapNumber === 11;
  return profileForLiveMode(mode) !== null || isArena(mode) || isPracticeTool(mode);
}

/** Por qué no hay recomendaciones en este modo (para mostrarlo en la UI). */
export function unsupportedReason(mode: string): string {
  return `${gameModeLabel(mode)}: todavía no hay recomendaciones para este modo.`;
}

/** `queueId` (LCU) → `gameMode` equivalente de la Live API, para reusar la misma lógica en el champ select. */
export function gameModeForQueue(queueId: number | null | undefined): string {
  if (!queueId) return 'CLASSIC';
  switch (queueId) {
    case 450:
      return 'ARAM';
    case 2400:
      return 'KIWI';
    case 900:
    case 1900:
    case 1010:
      return 'URF';
    case 1700:
    case 1710:
      return 'CHERRY';
    case 3140:
      return 'PRACTICETOOL';
    default:
      return 'CLASSIC';
  }
}
