import { describe, expect, it } from 'vitest';
import {
  UPDATE_CHECK_INTERVAL_MS,
  belowMinVersion,
  compareAppVersions,
  parseAppVersion,
  shortNotes,
  shouldCheckNow,
} from '../src';

describe('versiones', () => {
  it('compara numéricamente (0.10.0 > 0.9.0) y tolera la v y los sufijos', () => {
    expect(parseAppVersion('v0.3.1')).toEqual([0, 3, 1]);
    expect(parseAppVersion('0.4.0-beta.1')).toEqual([0, 4, 0]);
    expect(parseAppVersion('x')).toBeNull();
    expect(compareAppVersions('0.10.0', '0.9.0')).toBeGreaterThan(0);
    expect(compareAppVersions('0.3.0', '0.3.1')).toBeLessThan(0);
    expect(compareAppVersions('1.0.0', 'v1.0.0')).toBe(0);
  });
  it('por debajo del mínimo: solo si hay mínimo legible y la instalada es menor', () => {
    expect(belowMinVersion('0.2.1', '0.3.0')).toBe(true);
    expect(belowMinVersion('0.3.0', '0.3.0')).toBe(false);
    expect(belowMinVersion('0.4.0', '0.3.0')).toBe(false);
    expect(belowMinVersion('0.2.1', null)).toBe(false);
    expect(belowMinVersion('0.2.1', 'basura')).toBe(false);
    expect(belowMinVersion(null, '0.3.0')).toBe(false); // desarrollo: no se bloquea
  });
});

describe('cuándo revisar', () => {
  const H = 3_600_000;
  it('al abrir (nunca revisó) y cada 2 horas', () => {
    expect(
      shouldCheckNow({ now: 1000, lastCheck: 0, inGame: false, missedDuringGame: false }),
    ).toBe(true);
    expect(
      shouldCheckNow({
        now: 10 * H + 1 * H,
        lastCheck: 10 * H,
        inGame: false,
        missedDuringGame: false,
      }),
    ).toBe(false);
    expect(
      shouldCheckNow({
        now: 10 * H + UPDATE_CHECK_INTERVAL_MS,
        lastCheck: 10 * H,
        inGame: false,
        missedDuringGame: false,
      }),
    ).toBe(true);
  });
  it('nunca en medio de una partida; si se salteó, se hace apenas termina', () => {
    expect(
      shouldCheckNow({ now: 99 * H, lastCheck: 0, inGame: true, missedDuringGame: false }),
    ).toBe(false);
    expect(
      shouldCheckNow({ now: 99 * H, lastCheck: 10 * H, inGame: true, missedDuringGame: true }),
    ).toBe(false);
    // terminó la partida: aunque no hayan pasado 2 h, se revisa porque se había salteado
    expect(
      shouldCheckNow({
        now: 10 * H + 5 * 60_000,
        lastCheck: 10 * H,
        inGame: false,
        missedDuringGame: true,
      }),
    ).toBe(true);
  });
});

describe('novedades en pocas líneas', () => {
  it('saca títulos, viñetas, negritas y el aviso de SmartScreen; máximo 3 líneas', () => {
    const body = `## Novedades\n\n- **Perfil** del lobby con tu rango\n- Alto elo como respaldo\n- Actualizaciones con aviso\n- Otra cosa más\n\n- La app no está firmada por Windows: SmartScreen puede avisar.\nNahizu Sensei no está respaldado por Riot Games y no refleja...`;
    expect(shortNotes(body)).toEqual([
      'Novedades',
      'Perfil del lobby con tu rango',
      'Alto elo como respaldo',
    ]);
    expect(shortNotes(body, 2)).toHaveLength(2);
    expect(
      shortNotes(
        '- Perfil nuevo\n- Alto elo\n\n---\nInstalador para Windows\nSi ya tenías la app instalada, se actualiza sola.',
      ),
    ).toEqual(['Perfil nuevo', 'Alto elo']);
    expect(shortNotes(null)).toEqual([]);
    expect(shortNotes('- La app no está firmada por Windows: SmartScreen puede avisar.')).toEqual(
      [],
    );
    expect(shortNotes('x'.repeat(300))[0]).toHaveLength(138);
  });
});
