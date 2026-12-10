import { describe, expect, it } from 'vitest';
import {
  DEFAULT_HOTKEYS,
  accelFromEvent,
  accelFromMods,
  accelFromMouse,
  effectiveHotkeys,
  findConflict,
  isBareTypingKey,
  lolClash,
  normalizeAccel,
  prettyAccel,
  sameAccel,
} from '../lib/hotkeys';

const ev = (
  code: string,
  mods: Partial<Record<'ctrlKey' | 'altKey' | 'shiftKey' | 'metaKey', boolean>> = {},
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
    expect(accelFromEvent(ev('MetaLeft', { metaKey: true }))).toBeNull();
  });

  // ---- 1. teclas libres ----
  it('cualquier tecla o combinación vale: Ctrl+Espacio, Ctrl+< (IntlBackslash), Alt+X, una letra suelta', () => {
    expect(accelFromEvent(ev('Space', { ctrlKey: true }))).toBe('Ctrl+Space');
    expect(accelFromEvent(ev('IntlBackslash', { ctrlKey: true }))).toBe('Ctrl+IntlBackslash');
    expect(accelFromEvent(ev('KeyX', { altKey: true }))).toBe('Alt+KeyX');
    expect(accelFromEvent(ev('KeyV'))).toBe('KeyV');
    expect(accelFromEvent(ev('Digit1'))).toBe('Digit1');
    expect(accelFromEvent(ev('Numpad5', { ctrlKey: true, altKey: true, shiftKey: true }))).toBe(
      'Ctrl+Alt+Shift+Numpad5',
    );
    expect(accelFromEvent(ev('KeyK', { metaKey: true }))).toBe('Meta+KeyK');
  });

  it('los botones laterales del mouse (Mouse4/Mouse5) y la rueda valen; el clic izquierdo y el derecho, no', () => {
    expect(accelFromMouse(3)).toBe('Mouse4');
    expect(accelFromMouse(4)).toBe('Mouse5');
    expect(accelFromMouse(1)).toBe('Mouse3');
    expect(accelFromMouse(3, { ctrlKey: true })).toBe('Ctrl+Mouse4');
    expect(accelFromMouse(0)).toBeNull();
    expect(accelFromMouse(2)).toBeNull();
  });

  it('solo modificadores también vale (Ctrl + Alt)', () => {
    expect(accelFromMods({ ctrlKey: true, altKey: true })).toBe('Ctrl+Alt');
    expect(accelFromMods({})).toBeNull();
  });

  it('el guardado de antes sigue valiendo: ya no se descarta ninguna tecla en la app de escritorio', () => {
    const saved = { ptt: 'KeyV', confirm: 'Ctrl+KeyY', discard: 'F7' };
    expect(effectiveHotkeys(saved)).toEqual(saved);
    expect(effectiveHotkeys({})).toEqual(DEFAULT_HOTKEYS);
    expect(effectiveHotkeys({ ptt: 'Mouse4', confirm: 'Ctrl+Space' })).toEqual({
      ptt: 'Mouse4',
      confirm: 'Ctrl+Space',
      discard: 'F8',
    });
  });

  it('una letra suelta vale pero se avisa que también se activa al escribir', () => {
    for (const k of ['KeyV', 'Digit1', 'Space', 'Enter']) expect(isBareTypingKey(k), k).toBe(true);
    for (const k of ['F9', 'Ctrl+KeyV', 'Mouse4', 'IntlBackslash']) expect(isBareTypingKey(k), k).toBe(false);
  });

  it('por defecto: F9 para hablar, F10 confirmar y F8 descartar', () => {
    expect(DEFAULT_HOTKEYS).toEqual({ ptt: 'F9', confirm: 'F10', discard: 'F8' });
  });

  it('se muestran con nombre legible', () => {
    expect(prettyAccel('F9')).toBe('F9');
    expect(prettyAccel('Ctrl+Shift+KeyV')).toBe('Ctrl + Shift + V');
    expect(prettyAccel('Alt+Digit1')).toBe('Alt + 1');
    expect(prettyAccel('Ctrl+Space')).toBe('Ctrl + Espacio');
    expect(prettyAccel('Ctrl+IntlBackslash')).toBe('Ctrl + <');
    expect(prettyAccel('Mouse4')).toBe('Mouse 4 (lateral atrás)');
    expect(prettyAccel('Mouse5')).toBe('Mouse 5 (lateral adelante)');
    expect(prettyAccel('Ctrl+Alt')).toBe('Ctrl + Alt');
    expect(prettyAccel('Meta+Numpad3')).toBe('Windows + Num 3');
    expect(prettyAccel('ArrowUp')).toBe('↑');
  });

  // ---- 3. conflictos ----
  it('no deja asignar la misma combinación a dos funciones (aunque esté escrita distinto)', () => {
    const keys = { ptt: 'Ctrl+Space', confirm: 'F10', discard: 'F8' };
    expect(findConflict(keys, 'discard', 'Ctrl+Space')).toBe('ptt');
    expect(findConflict(keys, 'discard', 'control+Space')).toBe('ptt');
    expect(findConflict(keys, 'ptt', 'F10')).toBe('confirm');
    expect(findConflict(keys, 'ptt', 'Ctrl+Space')).toBeNull(); // la misma función puede conservarla
    expect(findConflict(keys, 'ptt', 'Ctrl+F10')).toBeNull(); // con otro modificador es otra combinación
    expect(normalizeAccel('shift+ctrl+KeyV')).toBe('Ctrl+Shift+KeyV');
    expect(sameAccel('Alt+Ctrl+KeyX', 'Ctrl+Alt+KeyX')).toBe(true);
  });

  it('si lo guardado trae dos funciones con la misma combinación, la segunda vuelve a la suya', () => {
    expect(effectiveHotkeys({ ptt: 'Ctrl+Space', confirm: 'ctrl+Space', discard: 'F7' })).toEqual({
      ptt: 'Ctrl+Space',
      confirm: 'F10',
      discard: 'F7',
    });
  });

  it('migra la tecla para hablar F1 (el LoL la usa para elegir aliados) a la de ahora', () => {
    expect(effectiveHotkeys({ ptt: 'F1' }).ptt).toBe('F9');
    expect(effectiveHotkeys({ ptt: 'F7' }).ptt).toBe('F7');
    expect(effectiveHotkeys({ confirm: 'F1' }).confirm).toBe('F1');
  });

  it('avisa cuando una tecla choca con el LoL, no con las de por defecto', () => {
    expect(lolClash('F2')).toMatch(/aliados/);
    expect(lolClash('Ctrl+KeyQ')).toMatch(/habilidades/);
    expect(lolClash('control+KeyQ')).toMatch(/habilidades/);
    for (const k of Object.values(DEFAULT_HOTKEYS)) expect(lolClash(k)).toBeNull();
  });
});
