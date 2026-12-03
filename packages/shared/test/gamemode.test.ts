import { describe, expect, it } from 'vitest';
import {
  gameModeForQueue,
  gameModeLabel,
  isPracticeTool,
  modeAdvice,
  supportsRecommendations,
  unsupportedReason,
} from '../src';

describe('modos de juego', () => {
  it('etiquetas en español; modos desconocidos se muestran tal cual', () => {
    expect(gameModeLabel('PRACTICETOOL')).toBe('Herramienta de práctica');
    expect(gameModeLabel('CLASSIC')).toBe('Grieta del Invocador');
    expect(gameModeLabel('MODO_NUEVO')).toBe('MODO_NUEVO');
  });
  it('la Grieta, ARAM/Caos/URF, Arena y la práctica reciben recomendaciones; los demás modos no', () => {
    expect(supportsRecommendations('CLASSIC', 11)).toBe(true);
    expect(supportsRecommendations('CLASSIC', 12)).toBe(false);
    for (const m of ['PRACTICETOOL', 'ARAM', 'KIWI', 'URF', 'ARURF', 'CHERRY'])
      expect(supportsRecommendations(m, 12)).toBe(true);
    expect(supportsRecommendations('TUTORIAL', 11)).toBe(false);
    expect(isPracticeTool('PRACTICETOOL')).toBe(true);
    expect(unsupportedReason('TUTORIAL')).toMatch(/Tutorial/);
  });

  it('meta del modo: propia en ARAM/Caos/URF; Arena y práctica usan la de la Grieta con su aviso', () => {
    expect(modeAdvice('ARAM')).toEqual({ own: 'aram', notice: null });
    expect(modeAdvice('KIWI').own).toBe('mayhem');
    expect(modeAdvice('CLASSIC')).toEqual({ own: null, notice: null });
    expect(modeAdvice('CHERRY').own).toBeNull();
    expect(modeAdvice('CHERRY').notice).toMatch(/Arena/);
    expect(modeAdvice('PRACTICETOOL').notice).toMatch(/Grieta/);
  });

  it('la cola del cliente se traduce al modo de la Live API', () => {
    expect(gameModeForQueue(450)).toBe('ARAM');
    expect(gameModeForQueue(2400)).toBe('KIWI');
    expect(gameModeForQueue(1900)).toBe('URF');
    expect(gameModeForQueue(1700)).toBe('CHERRY');
    expect(gameModeForQueue(1740)).toBe('CHERRY');
    expect(gameModeForQueue(480)).toBe('CLASSIC'); // Swiftplay = Grieta
    expect(gameModeForQueue(4320)).toBe('JADE');
    expect(modeAdvice('JADE').notice).toMatch(/Jade.*no hay recomendaciones/);
    expect(modeAdvice('CLASSIC').notice).toBeNull();
    expect(gameModeForQueue(420)).toBe('CLASSIC');
    expect(gameModeForQueue(null)).toBe('CLASSIC');
  });
});
