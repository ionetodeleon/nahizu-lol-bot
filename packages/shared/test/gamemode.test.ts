import { describe, expect, it } from 'vitest';
import { gameModeLabel, isPracticeTool, supportsRecommendations, unsupportedReason } from '../src';

describe('modos de juego', () => {
  it('etiquetas en español; modos desconocidos se muestran tal cual', () => {
    expect(gameModeLabel('PRACTICETOOL')).toBe('Herramienta de práctica');
    expect(gameModeLabel('CLASSIC')).toBe('Grieta del Invocador');
    expect(gameModeLabel('MODO_NUEVO')).toBe('MODO_NUEVO');
  });
  it('solo CLASSIC en el mapa 11 recibe recomendaciones (no la herramienta de práctica ni ARAM)', () => {
    expect(supportsRecommendations('CLASSIC', 11)).toBe(true);
    expect(supportsRecommendations('PRACTICETOOL', 11)).toBe(false);
    expect(supportsRecommendations('ARAM', 12)).toBe(false);
    expect(isPracticeTool('PRACTICETOOL')).toBe(true);
    expect(unsupportedReason('PRACTICETOOL')).toMatch(/práctica/);
    expect(unsupportedReason('ARAM')).toMatch(/ARAM/);
  });
});
