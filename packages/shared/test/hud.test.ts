import { describe, expect, it } from 'vitest';
import {
  DEFAULT_SETTINGS,
  HUD_MODES,
  HUD_STAGES,
  HUD_WIDGETS,
  Settings,
  SettingsPatch,
  hudModeOf,
  reorder,
  resolveHud,
  slotKey,
  widgetsFor,
} from '../src';

describe('hudModeOf', () => {
  it('Arena, ARAM (y Caos) y el resto como Grieta', () => {
    expect(hudModeOf('CHERRY')).toBe('arena');
    expect(hudModeOf('ARAM')).toBe('aram');
    expect(hudModeOf('KIWI')).toBe('aram');
    expect(hudModeOf('CLASSIC')).toBe('rift');
    expect(hudModeOf(null)).toBe('rift');
  });
});

describe('presets', () => {
  it('Completo muestra todo lo que existe en esa etapa y modo', () => {
    for (const mode of HUD_MODES)
      for (const stage of HUD_STAGES) {
        const r = resolveHud('full', undefined, mode, stage);
        expect(r.visible.sort()).toEqual(
          widgetsFor(mode, stage)
            .map((w) => w.id)
            .sort(),
        );
      }
  });
  it('Simple en partida: timers de objetivos y nada más en la Grieta', () => {
    expect(resolveHud('simple', undefined, 'rift', 'game').visible).toEqual(['objectives']);
  });
  it('Simple en Arena y ARAM deja los aumentos (lo que decide la partida)', () => {
    expect(resolveHud('simple', undefined, 'arena', 'game').visible).toEqual(['objectives', 'aug']);
    expect(resolveHud('simple', undefined, 'aram', 'game').has('aug')).toBe(true);
  });
  it('los widgets de un modo no aparecen en otro', () => {
    expect(resolveHud('full', undefined, 'arena', 'game').has('jungla')).toBe(false);
    expect(resolveHud('full', undefined, 'rift', 'game').has('aug')).toBe(false);
  });
  it('Simple siempre es un subconjunto de Completo', () => {
    for (const mode of HUD_MODES)
      for (const stage of HUD_STAGES) {
        const full = resolveHud('full', undefined, mode, stage).visible;
        for (const id of resolveHud('simple', undefined, mode, stage).visible)
          expect(full).toContain(id);
      }
  });
});

describe('Personalizado', () => {
  it('sin nada guardado empieza igual que Completo', () => {
    expect(resolveHud('custom', {}, 'rift', 'game').visible).toEqual(
      resolveHud('full', undefined, 'rift', 'game').visible,
    );
  });
  it('apaga widgets y es independiente por etapa y por modo', () => {
    const custom = { [slotKey('rift', 'game')]: { hidden: ['enemies', 'voz'], order: [] } };
    expect(resolveHud('custom', custom, 'rift', 'game').has('enemies')).toBe(false);
    expect(resolveHud('custom', custom, 'rift', 'game').has('voz')).toBe(false);
    expect(resolveHud('custom', custom, 'aram', 'game').has('enemies')).toBe(true);
    expect(resolveHud('custom', custom, 'rift', 'select').visible).toEqual(
      resolveHud('full', undefined, 'rift', 'select').visible,
    );
  });
  it('el orden elegido se respeta dentro de cada zona y la zona principal va siempre antes', () => {
    const custom = {
      [slotKey('rift', 'game')]: { hidden: [], order: ['voz', 'build', 'enemies', 'power'] },
    };
    const v = resolveHud('custom', custom, 'rift', 'game').visible;
    expect(v.indexOf('voz')).toBeLessThan(v.indexOf('build'));
    expect(v.indexOf('enemies')).toBeLessThan(v.indexOf('power'));
    const lastMain = Math.max(v.indexOf('enemies'), v.indexOf('power'), v.indexOf('objectives'));
    expect(lastMain).toBeLessThan(v.indexOf('voz'));
  });
  it('ignora ids que no existen en ese modo', () => {
    const custom = { [slotKey('arena', 'game')]: { hidden: ['jungla'], order: ['jungla', 'aug'] } };
    expect(() => resolveHud('custom', custom, 'arena', 'game')).not.toThrow();
  });
});

describe('reorder', () => {
  it('mueve dentro de la misma zona', () => {
    const o = reorder([], 'rift', 'game', 'voz', 'avisos')!;
    expect(o.indexOf('voz')).toBeLessThan(o.indexOf('avisos'));
  });
  it('no deja mover entre zonas (así no se rompe la prioridad del HUD)', () => {
    expect(reorder([], 'rift', 'game', 'voz', 'enemies')).toBeNull();
    expect(reorder([], 'rift', 'game', 'voz', 'voz')).toBeNull();
  });
});

describe('ajustes del HUD', () => {
  it('un usuario nuevo arranca en Simple y sin introducción vista', () => {
    expect(DEFAULT_SETTINGS.hudPreset).toBe('simple');
    expect(DEFAULT_SETTINGS.onboarded).toBe(false);
    expect(DEFAULT_SETTINGS.tipsSeen).toEqual([]);
  });
  it('valida el preset y los ids de widget', () => {
    expect(SettingsPatch.safeParse({ hudPreset: 'full' }).success).toBe(true);
    expect(SettingsPatch.safeParse({ hudPreset: 'raro' }).success).toBe(false);
    expect(
      SettingsPatch.safeParse({ hudCustom: { 'rift:game': { hidden: ['no-existe'], order: [] } } })
        .success,
    ).toBe(false);
    expect(Settings.parse({}).hudCustom).toEqual({});
  });
  it('cada widget tiene id único', () => {
    const ids = HUD_WIDGETS.map((w) => w.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});
