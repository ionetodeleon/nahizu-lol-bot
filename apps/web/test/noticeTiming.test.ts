import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_NOTICE_MS, getNoticeMs, PausableTimer, setNoticeMs } from '../lib/noticeTiming';

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('duración de los avisos temporales', () => {
  it('por defecto 3 s, configurable entre 1 y 15 s', () => {
    expect(DEFAULT_NOTICE_MS).toBe(3000);
    setNoticeMs(5000);
    expect(getNoticeMs()).toBe(5000);
    setNoticeMs(100);
    expect(getNoticeMs()).toBe(1000);
    setNoticeMs(99_000);
    expect(getNoticeMs()).toBe(15_000);
    setNoticeMs(3000);
  });
  it('se cierra solo a los 3 s', () => {
    const done = vi.fn();
    new PausableTimer(3000, done);
    vi.advanceTimersByTime(2999);
    expect(done).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(done).toHaveBeenCalledOnce();
  });
  it('el mouse encima pausa y al salir sigue con el tiempo que quedaba', () => {
    const done = vi.fn();
    const t = new PausableTimer(3000, done);
    vi.advanceTimersByTime(2000);
    t.pause();
    vi.advanceTimersByTime(60_000);
    expect(done).not.toHaveBeenCalled();
    t.resume();
    vi.advanceTimersByTime(999);
    expect(done).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(done).toHaveBeenCalledOnce();
  });
  it('cancelar (cierre con click) no deja nada pendiente', () => {
    const done = vi.fn();
    const t = new PausableTimer(3000, done);
    t.cancel();
    vi.advanceTimersByTime(10_000);
    expect(done).not.toHaveBeenCalled();
  });
});
