import { describe, expect, it } from 'vitest';
import { agoEs, metaLine } from '../src/meta-line';

const now = Date.parse('2026-12-03T12:00:00Z');
describe('metaLine', () => {
  it('formatea el tiempo en español', () => {
    expect(agoEs('2026-12-03T11:59:50Z', now)).toBe('hace un momento');
    expect(agoEs('2026-12-03T11:30:00Z', now)).toBe('hace 30 min');
    expect(agoEs('2026-12-03T09:00:00Z', now)).toBe('hace 3 h');
    expect(agoEs('2026-11-30T12:00:00Z', now)).toBe('hace 3 días');
    expect(agoEs('2026-12-04T12:00:00Z', now)).toBe('hace un momento');
    expect(agoEs('basura', now)).toBe('hace un tiempo');
  });
  it('arma la línea completa', () => {
    expect(
      metaLine({ patch: '15.9', matches: 12480, generatedAt: '2026-12-03T09:00:00Z' }, now),
    ).toBe('Meta: parche 15.9 · 12.480 partidas · actualizada hace 3 h');
  });
  it('sin fecha dice que son datos locales y sin datos lo avisa', () => {
    expect(metaLine({ patch: '15.9', matches: 640, generatedAt: null }, now)).toContain(
      'datos de esta PC',
    );
    expect(metaLine(null, now)).toContain('todavía no hay datos');
  });
});
