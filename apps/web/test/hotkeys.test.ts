import { describe, expect, it } from 'vitest';
import {
  DEFAULT_HOTKEYS,
  accelFromEvent,
  effectiveHotkeys,
  isGlobalSafe,
  lolClash,
  prettyAccel,
} from '../lib/hotkeys';

const ev = (
  code: string,
  mods: Partial<Record<'ctrlKey' | 'altKey' | 'shiftKey', boolean>> = {},
) => ({
  code,
  ctrlKey: false,
  altKey: false,
  shiftKey: false,
  ...mods,
});

describe('atajos (aceleradores)', () => {
  it('arma el acelerador con los modificadores y la tecla; un modificador solo no cuenta', () => {
    expect(accelFromEvent(ev('F9'))).toBe('F9');
    expect(accelFromEvent(ev('KeyV', { ctrlKey: true, shiftKey: true }))).toBe('Ctrl+Shift+KeyV');
    expect(accelFromEvent(ev('ControlLeft', { ctrlKey: true }))).toBeNull();
    expect(accelFromEvent(ev('ShiftRight', { shiftKey: true }))).toBeNull();
  });

  it('las teclas F y las combinaciones son globales seguras; una letra o número solos, no (bloquearían el chat del juego)', () => {
    for (const ok of ['F8', 'F9', 'F10', 'Ctrl+KeyV', 'Alt+Digit1', 'Shift+F2'])
      expect(isGlobalSafe(ok), ok).toBe(true);
    for (const bad of ['KeyV', 'KeyY', 'Digit1', 'Space', 'Enter'])
      expect(isGlobalSafe(bad), bad).toBe(false);
  });

  it('por defecto: F9 para hablar, F10 confirmar y F8 descartar (todas globales seguras)', () => {
    expect(DEFAULT_HOTKEYS).toEqual({ ptt: 'F9', confirm: 'F10', discard: 'F8' });
    for (const k of Object.values(DEFAULT_HOTKEYS)) expect(isGlobalSafe(k)).toBe(true);
  });

  it('en la app de escritorio, una letra suelta guardada de antes (V) vuelve a la tecla por defecto; en el navegador se respeta', () => {
    const saved = { ptt: 'KeyV', confirm: 'Ctrl+KeyY', discard: 'F7' };
    expect(effectiveHotkeys(saved, true)).toEqual({
      ptt: 'F9',
      confirm: 'Ctrl+KeyY',
      discard: 'F7',
    });
    expect(effectiveHotkeys(saved, false)).toEqual(saved);
    expect(effectiveHotkeys({}, true)).toEqual(DEFAULT_HOTKEYS);
  });

  it('se muestran legibles', () => {
    expect(prettyAccel('F9')).toBe('F9');
    expect(prettyAccel('Ctrl+Shift+KeyV')).toBe('Ctrl + Shift + V');
    expect(prettyAccel('Alt+Digit1')).toBe('Alt + 1');
  });

  it('migra la tecla para hablar F1 (el LoL la usa para elegir aliados) a la de ahora', () => {
    expect(effectiveHotkeys({ ptt: 'F1' }, true).ptt).toBe('F9');
    expect(effectiveHotkeys({ ptt: 'F7' }, true).ptt).toBe('F7');
    expect(effectiveHotkeys({ confirm: 'F1' }, true).confirm).toBe('F1');
  });

  it('avisa cuando una tecla choca con el LoL, no con las de por defecto', () => {
    expect(lolClash('F2')).toMatch(/aliados/);
    expect(lolClash('Ctrl+KeyQ')).toMatch(/habilidades/);
    for (const k of Object.values(DEFAULT_HOTKEYS)) expect(lolClash(k)).toBeNull();
  });
});
