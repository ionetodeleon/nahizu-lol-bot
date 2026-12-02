'use client';

import { useEffect, useRef, useState } from 'react';
import { useToast } from './Toast';

/** "Recalcular": respuesta inmediata (spinner) y un aviso al terminar; si el valor `watch` (la recomendación) cambia, termina antes. */
export function RecalcButton({ onClick, watch }: { onClick: () => void; watch: unknown }) {
  const { toast } = useToast();
  const [busy, setBusy] = useState(false);
  const first = useRef(watch);
  useEffect(() => {
    if (busy && watch !== first.current) {
      setBusy(false);
      toast('ok', 'Recomendación recalculada.');
    }
  }, [watch, busy, toast]);
  useEffect(() => {
    if (!busy) return;
    const t = setTimeout(() => {
      setBusy(false);
      toast('info', 'Recalculado: la recomendación sigue siendo la misma.');
    }, 4000);
    return () => clearTimeout(t);
  }, [busy, toast]);
  return (
    <button
      type="button"
      disabled={busy}
      onClick={() => {
        first.current = watch;
        setBusy(true);
        onClick();
      }}
      className="rounded-lg border border-line px-3 py-1 text-ink hover:border-accent"
      data-testid="recalculate"
    >
      {busy ? (
        <>
          <span className="spinner" aria-hidden="true" /> Recalculando…
        </>
      ) : (
        'Recalcular'
      )}
    </button>
  );
}
