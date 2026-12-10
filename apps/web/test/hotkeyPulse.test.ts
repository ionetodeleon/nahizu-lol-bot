import { describe, expect, it } from 'vitest';
import { EMPTY_PULSES, PULSE_MS, applyPulse, isLit } from '../lib/useHotkeyPulse';

const keys = { ptt: 'Ctrl+Space', confirm: 'F10', discard: 'Mouse4' };

describe('indicador en vivo «Tecla detectada ✓»', () => {
  it('se prende al apretar el atajo (con cualquier escritura de la combinación) y solo el de esa función', () => {
    const p = applyPulse(EMPTY_PULSES, keys, 'control+Space', true, 1000);
    expect(p.ptt).toEqual({ down: true, at: 1000 });
    expect(p.confirm.at).toBeNull();
    expect(isLit(p.ptt, 1000)).toBe(true);
    expect(isLit(p.confirm, 1000)).toBe(false);
  });

  it('sigue prendido mientras está apretada y unos segundos después de soltar, y se apaga solo', () => {
    let p = applyPulse(EMPTY_PULSES, keys, 'F10', true, 5000);
    expect(isLit(p.confirm, 5000 + 60_000)).toBe(true); // apretada: prendida
    p = applyPulse(p, keys, 'F10', false, 5200);
    expect(p.confirm.down).toBe(false);
    expect(isLit(p.confirm, 5200)).toBe(true);
    expect(isLit(p.confirm, 5000 + PULSE_MS - 1)).toBe(true);
    expect(isLit(p.confirm, 5000 + PULSE_MS)).toBe(false);
  });

  it('el botón lateral del mouse también lo prende', () => {
    const p = applyPulse(EMPTY_PULSES, keys, 'Mouse4', true, 10);
    expect(p.discard.down).toBe(true);
  });

  it('una tecla que no es de ningún atajo no cambia nada', () => {
    expect(applyPulse(EMPTY_PULSES, keys, 'F6', true, 1)).toBe(EMPTY_PULSES);
  });

  it('el soltar genérico del navegador (*) apaga solo los que estaban apretados', () => {
    let p = applyPulse(EMPTY_PULSES, keys, 'Ctrl+Space', true, 1);
    p = applyPulse(p, keys, '*', false, 2);
    expect(p.ptt.down).toBe(false);
    expect(p.confirm).toEqual({ down: false, at: null });
  });
});
