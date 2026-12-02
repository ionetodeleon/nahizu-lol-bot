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

/** Las recomendaciones se calculan solo para partidas normales/ranked en la Grieta (mapa 11). */
export function supportsRecommendations(mode: string, mapNumber: number): boolean {
  return mode === 'CLASSIC' && mapNumber === 11;
}

/** Por qué no hay recomendaciones en este modo (para mostrarlo en la UI). */
export function unsupportedReason(mode: string): string {
  return isPracticeTool(mode)
    ? 'Herramienta de práctica: no hay rivales reales, así que no recomiendo ítems.'
    : `${gameModeLabel(mode)}: las recomendaciones son solo para la Grieta del Invocador.`;
}
