'use client';

import { friendlyError } from '@/lib/errors';
import { UPDATE_CHECK_INTERVAL_MS, shouldCheckNow } from '@lolcoach/shared';
import { useCallback, useEffect, useRef, useState } from 'react';
import { checkForUpdate, type AvailableUpdate } from './tauri';

export type UpdatePhase = 'idle' | 'prompt' | 'installing' | 'later';

/**
 * Revisa si hay una versión nueva al abrir la app y cada 2 horas, NUNCA en medio de una partida (si toca y se está jugando, lo hace apenas termina),
 * y maneja el aviso: "Actualizar ahora" o "Más tarde" (en ese caso la app la instala sola al cerrarse).
 */
export function useUpdater(inGame: boolean, ready = true) {
  const [update, setUpdate] = useState<AvailableUpdate | null>(null);
  const [phase, setPhase] = useState<UpdatePhase>('idle');
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const lastCheck = useRef(0);
  const missed = useRef(false);
  const dismissed = useRef<string | null>(null);

  const run = useCallback(async () => {
    lastCheck.current = Date.now();
    missed.current = false;
    const u = await checkForUpdate();
    if (!u) return;
    setUpdate(u);
    if (u.version !== dismissed.current) setPhase((p) => (p === 'installing' ? p : 'prompt'));
  }, []);

  useEffect(() => {
    // Hasta que se sepa en qué fase está el juego no se revisa (si no, se podría revisar justo en medio de una partida).
    if (!ready) return;
    const tick = () => {
      const now = Date.now();
      const due = lastCheck.current === 0 || now - lastCheck.current >= UPDATE_CHECK_INTERVAL_MS;
      if (inGame && due) missed.current = true; // toca, pero se está jugando: se hace al terminar
      if (
        shouldCheckNow({
          now,
          lastCheck: lastCheck.current,
          inGame,
          missedDuringGame: missed.current,
        })
      )
        void run();
    };
    tick();
    const t = setInterval(tick, 60_000);
    return () => clearInterval(t);
  }, [inGame, ready, run]);

  const installNow = useCallback(async () => {
    if (!update) return;
    setError(null);
    setProgress(null);
    setPhase('installing');
    try {
      await update.install(setProgress);
    } catch (err) {
      setError(
        friendlyError(
          err,
          'No pude instalar la actualización. Probá de nuevo; si sigue igual, bajá el instalador desde la página de releases.',
        ),
      );
      setPhase('prompt');
    }
  }, [update]);

  const later = useCallback(async () => {
    if (!update) return;
    dismissed.current = update.version;
    await update.installOnExit().catch(() => {});
    setPhase('later');
  }, [update]);

  /** Vuelve a mostrar el aviso (botón de la barra superior). */
  const reopen = useCallback(
    () => setPhase((p) => (p === 'later' || p === 'idle' ? 'prompt' : p)),
    [],
  );

  return {
    update,
    phase,
    progress,
    error,
    /** El aviso no se muestra en medio de una partida. */
    visible: !!update && (phase === 'prompt' || phase === 'installing') && !inGame,
    installNow,
    later,
    reopen,
  };
}
