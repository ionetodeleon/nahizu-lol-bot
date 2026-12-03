'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

/** Cuánto dura un aviso temporal en pantalla (Configuración → Avisos). Por defecto 3 s. */
export const DEFAULT_NOTICE_MS = 3000;
let noticeMs = DEFAULT_NOTICE_MS;
export const getNoticeMs = (): number => noticeMs;
export const setNoticeMs = (ms: number): void => {
  noticeMs = Math.min(15_000, Math.max(1000, Math.round(ms)));
};

/**
 * Un temporizador que se puede pausar (el mouse encima) y reanudar con el tiempo que quedaba. Una sola cuenta atrás por aviso.
 */
export class PausableTimer {
  private left: number;
  private started = 0;
  private id: ReturnType<typeof setTimeout> | undefined;
  constructor(
    ms: number,
    private readonly onDone: () => void,
  ) {
    this.left = ms;
    this.resume();
  }
  pause(): void {
    if (this.id === undefined) return;
    clearTimeout(this.id);
    this.id = undefined;
    this.left = Math.max(0, this.left - (Date.now() - this.started));
  }
  resume(): void {
    if (this.id !== undefined) return;
    this.started = Date.now();
    this.id = setTimeout(() => {
      this.id = undefined;
      this.onDone();
    }, this.left);
  }
  cancel(): void {
    if (this.id !== undefined) clearTimeout(this.id);
    this.id = undefined;
  }
}

/**
 * Estado que se borra solo a los N segundos (3 por defecto): para los mensajes informativos que van pegados a un botón
 * («No pude guardar…», «Importé las runas»). Pasar el mouse por encima pausa la cuenta; un valor nuevo la reinicia.
 */
export function useExpiring<T>(): {
  value: T | null;
  set: (v: T | null) => void;
  hover: { onMouseEnter: () => void; onMouseLeave: () => void };
} {
  const [value, setValue] = useState<T | null>(null);
  const timer = useRef<PausableTimer | null>(null);
  const set = useCallback((v: T | null) => {
    timer.current?.cancel();
    setValue(v);
    timer.current = v === null ? null : new PausableTimer(getNoticeMs(), () => setValue(null));
  }, []);
  useEffect(() => () => timer.current?.cancel(), []);
  const hover = {
    onMouseEnter: () => timer.current?.pause(),
    onMouseLeave: () => timer.current?.resume(),
  };
  return { value, set, hover };
}
