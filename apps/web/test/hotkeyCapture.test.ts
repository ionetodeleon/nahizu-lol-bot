import { describe, expect, it } from 'vitest';
import {
  captureKeyDown,
  captureKeyUp,
  captureMouseDown,
  capturePreview,
  mergePeak,
} from '../lib/hotkeyCapture';

const k = (code: string, m: Partial<Record<'ctrlKey' | 'altKey' | 'shiftKey' | 'metaKey', boolean>> = {}) => ({
  code,
  ctrlKey: false,
  altKey: false,
  shiftKey: false,
  ...m,
});

describe('captura de un atajo apretándolo', () => {
  it('Ctrl+Espacio, Ctrl+< (IntlBackslash), Alt+X y una tecla F se capturan al apretar la tecla principal', () => {
    expect(captureKeyDown(k('Space', { ctrlKey: true }))).toEqual({ kind: 'accel', accel: 'Ctrl+Space' });
    expect(captureKeyDown(k('IntlBackslash', { ctrlKey: true }))).toEqual({
      kind: 'accel',
      accel: 'Ctrl+IntlBackslash',
    });
    expect(captureKeyDown(k('KeyX', { altKey: true }))).toEqual({ kind: 'accel', accel: 'Alt+KeyX' });
    expect(captureKeyDown(k('F9'))).toEqual({ kind: 'accel', accel: 'F9' });
  });

  it('mientras solo hay modificadores apretados, muestra la vista previa y espera la tecla', () => {
    expect(captureKeyDown(k('ControlLeft', { ctrlKey: true }))).toEqual({ kind: 'preview', text: 'Ctrl + …' });
    expect(captureKeyDown(k('AltLeft', { ctrlKey: true, altKey: true }))).toEqual({
      kind: 'preview',
      text: 'Ctrl + Alt + …',
    });
    expect(capturePreview({})).toBe('Apretá la combinación…');
  });

  it('los botones laterales del mouse se capturan; el clic izquierdo y el derecho siguen siendo clics', () => {
    expect(captureMouseDown(3, {})).toEqual({ kind: 'accel', accel: 'Mouse4' });
    expect(captureMouseDown(4, { ctrlKey: true })).toEqual({ kind: 'accel', accel: 'Ctrl+Mouse5' });
    expect(captureMouseDown(0, {})).toEqual({ kind: 'none' });
    expect(captureMouseDown(2, {})).toEqual({ kind: 'none' });
  });

  it('Esc cancela; con un modificador (Ctrl+Esc) es un atajo más', () => {
    expect(captureKeyDown(k('Escape'))).toEqual({ kind: 'cancel' });
    expect(captureKeyDown(k('Escape', { ctrlKey: true }))).toEqual({ kind: 'accel', accel: 'Ctrl+Escape' });
  });

  it('apretar y soltar solo modificadores (Ctrl + Alt) deja esa combinación', () => {
    let peak = {};
    peak = mergePeak(peak, { ctrlKey: true });
    peak = mergePeak(peak, { ctrlKey: true, altKey: true });
    // se suelta Alt: todavía queda Ctrl apretada → solo vista previa
    expect(captureKeyUp(k('AltLeft', { ctrlKey: true }), peak)).toEqual({ kind: 'preview', text: 'Ctrl + …' });
    peak = mergePeak(peak, { ctrlKey: true });
    // se suelta Ctrl: ya no queda ninguna → vale el máximo que hubo
    expect(captureKeyUp(k('ControlLeft'), peak)).toEqual({ kind: 'accel', accel: 'Ctrl+Alt' });
  });

  it('soltar una tecla normal no cierra nada', () => {
    expect(captureKeyUp(k('KeyV'), {})).toEqual({ kind: 'none' });
  });
});
