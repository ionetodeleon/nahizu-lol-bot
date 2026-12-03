'use client';

import { useEffect, useState, type ReactNode } from 'react';

/**
 * Avisos temporales de la partida: aparecen superpuestos (no mueven el layout) cuando cambia `signature` y se van solos a los 14 s.
 * Lo mismo queda siempre disponible en la pestaña «Avisos» del dock.
 */
export function NoticeOverlay({ signature, children }: { signature: string; children: ReactNode }) {
  const [shown, setShown] = useState<string | null>(null);
  useEffect(() => {
    if (!signature.replace(/\|/g, '')) {
      setShown(null);
      return;
    }
    setShown(signature);
    const id = setTimeout(() => setShown(null), 14_000);
    return () => clearTimeout(id);
  }, [signature]);
  if (shown === null) return null;
  return (
    <div
      className="toast-in pointer-events-auto fixed right-4 top-16 z-[80] flex max-h-[60vh] w-[28rem] max-w-[92vw] flex-col gap-2 overflow-y-auto rounded-xl border border-accent/40 bg-raised p-3 shadow-2xl"
      role="status"
      data-testid="hud-notices"
    >
      <button
        type="button"
        onClick={() => setShown(null)}
        aria-label="Cerrar aviso"
        className="absolute right-2 top-1 text-dim hover:text-ink"
      >
        ✕
      </button>
      {children}
    </div>
  );
}
