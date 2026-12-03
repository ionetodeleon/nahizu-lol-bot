import { describe, expect, it } from 'vitest';
import { parseWindowMode } from '../src/lcu/api';

describe('parseWindowMode', () => {
  it('0 pantalla completa, 1 ventana, 2 sin bordes', () => {
    expect(parseWindowMode({ General: { WindowMode: 0 } })).toBe('fullscreen');
    expect(parseWindowMode({ General: { WindowMode: 1 } })).toBe('windowed');
    expect(parseWindowMode({ General: { WindowMode: 2 } })).toBe('borderless');
  });
  it('cualquier otra forma no se inventa', () => {
    for (const raw of [
      null,
      {},
      { General: {} },
      { General: { WindowMode: 7 } },
      { General: { WindowMode: '2' } },
      'x',
    ])
      expect(parseWindowMode(raw)).toBeNull();
  });
});
