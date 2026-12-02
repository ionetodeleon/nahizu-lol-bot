'use client';

import { useEffect, useState } from 'react';

/**
 * Mantiene la pantalla encendida mientras `active` (Screen Wake Lock API). Se vuelve a pedir al volver a la pestaña (el navegador lo suelta
 * al ocultarla). Sin soporte, devuelve `false` y la pantalla se apaga como siempre (en iOS antiguos).
 */
export function useWakeLock(active: boolean): boolean {
  const [held, setHeld] = useState(false);
  useEffect(() => {
    if (!active || typeof navigator === 'undefined' || !('wakeLock' in navigator)) return;
    let lock: WakeLockSentinel | null = null;
    let cancelled = false;
    const acquire = async () => {
      try {
        lock = await navigator.wakeLock.request('screen');
        if (cancelled) return void lock.release().catch(() => {});
        setHeld(true);
        lock.addEventListener('release', () => setHeld(false));
      } catch {
        setHeld(false); // permiso denegado o batería baja: no pasa nada
      }
    };
    const onVisible = () => {
      if (document.visibilityState === 'visible' && (!lock || lock.released)) void acquire();
    };
    void acquire();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onVisible);
      void lock?.release().catch(() => {});
      setHeld(false);
    };
  }, [active]);
  return held;
}
