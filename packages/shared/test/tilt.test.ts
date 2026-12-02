import { describe, expect, it } from 'vitest';
import { lpToday, tiltAdvice, type LpPoint } from '../src';

const NOW = new Date(2026, 11, 7, 22, 0).getTime();
const H = 3_600_000;
const M = 60_000;
/** Partida ranked de hoy: `ago` = minutos atrás en que EMPEZÓ; 30 min de duración. */
const g = (ago: number, win: boolean, queueId = 420) => ({
  createdAt: NOW - ago * M,
  durationSec: 1800,
  win,
  queueId,
});

describe('anti-tilt', () => {
  it('3 derrotas seguidas → aviso tranquilo con el resumen del día', () => {
    const a = tiltAdvice(
      [g(30, false), g(80, false), g(130, false), g(180, true), g(230, true)],
      NOW,
    );
    expect(a).toMatchObject({ show: true, reason: 'streak', wins: 2, losses: 3 });
    expect(a.summary).toBe('Hoy: 2V 3D');
    expect(a.suggestion).toBe('Ya van 3 derrotas seguidas. ¿Cortás 20 minutos?');
  });

  it('2 derrotas no avisan; una victoria en el medio corta la racha', () => {
    expect(tiltAdvice([g(30, false), g(80, false)], NOW).show).toBe(false);
    expect(tiltAdvice([g(30, false), g(80, true), g(130, false), g(180, false)], NOW).show).toBe(
      false,
    );
  });

  it('4 derrotas de las últimas 5, aunque no sean seguidas', () => {
    const a = tiltAdvice(
      [g(30, false), g(80, true), g(130, false), g(180, false), g(230, false)],
      NOW,
    );
    expect(a).toMatchObject({ show: true, reason: 'four_of_five' });
    expect(a.suggestion).toMatch(/4 de las últimas 5/);
  });

  it('más de 3 h jugando seguido (pausas cortas); una pausa larga reinicia la sesión', () => {
    // Partidas cada 55 min durante ~3,5 h, todas ganadas.
    const seguidas = [g(10, true), g(65, true), g(120, true), g(175, true), g(230, true)];
    const a = tiltAdvice(seguidas, NOW);
    expect(a).toMatchObject({ show: true, reason: 'long' });
    expect(a.sessionHours).toBeGreaterThan(3);
    expect(a.suggestion).toMatch(/hace \d+(\.\d)? h/);
    // Con una pausa de 2 h en el medio, la sesión actual es corta.
    const conPausa = [g(10, true), g(65, true), g(300, true), g(355, true), g(410, true)];
    expect(tiltAdvice(conPausa, NOW).show).toBe(false);
  });

  it('las reglas son configurables', () => {
    const m = [g(30, false), g(80, false)];
    expect(tiltAdvice(m, NOW, { rules: { losses: 2 } }).show).toBe(true);
    expect(tiltAdvice([g(10, true), g(65, true)], NOW, { rules: { hours: 1 } }).show).toBe(true);
  });

  it('solo cuenta ranked y solo lo de hoy', () => {
    const normales = [g(30, false, 400), g(80, false, 400), g(130, false, 400)];
    expect(tiltAdvice(normales, NOW)).toMatchObject({ show: false, wins: 0, losses: 0 });
    const ayer = [
      { ...g(30, false), createdAt: NOW - 30 * H },
      { ...g(80, false), createdAt: NOW - 31 * H },
      { ...g(130, false), createdAt: NOW - 32 * H },
    ];
    expect(tiltAdvice(ayer, NOW).show).toBe(false);
    expect(tiltAdvice([], NOW)).toMatchObject({ show: false, summary: 'Hoy: 0V 0D' });
  });

  it('PL del día: contra el último punto de antes de hoy (o el primero de hoy)', () => {
    const p = (hoursAgo: number, lp: number, division = 'II'): LpPoint => ({
      at: NOW - hoursAgo * H,
      tier: 'GOLD',
      division,
      lp,
    });
    expect(lpToday([p(30, 80), p(3, 60), p(1, 35)], NOW)).toBe(-45);
    expect(lpToday([p(3, 60), p(1, 35)], NOW)).toBe(-25); // sin punto previo: desde el primero de hoy
    expect(lpToday([p(30, 80)], NOW)).toBeNull(); // nada hoy
    const a = tiltAdvice([g(30, false), g(80, false), g(130, false)], NOW, {
      lp: [p(30, 80), p(1, 35)],
    });
    expect(a.summary).toBe('Hoy: 0V 3D, −45 PL');
    expect(a.lpDelta).toBe(-45);
  });
});
