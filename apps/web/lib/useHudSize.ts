'use client';

import { useEffect, useState } from 'react';

/** Debajo de este alto o ancho de ventana el HUD pasa al modo compacto (1366×768, 1280×720, ventana partida al medio). */
export const COMPACT_MAX_HEIGHT = 960;
export const COMPACT_MAX_WIDTH = 1600;

export function isCompact(width: number, height: number): boolean {
  return height < COMPACT_MAX_HEIGHT || width < COMPACT_MAX_WIDTH;
}

/** Modo compacto automático según el tamaño de la ventana. */
export function useCompact(): boolean {
  const [compact, setCompact] = useState(false);
  useEffect(() => {
    const on = () => setCompact(isCompact(window.innerWidth, window.innerHeight));
    on();
    window.addEventListener('resize', on);
    return () => window.removeEventListener('resize', on);
  }, []);
  return compact;
}
