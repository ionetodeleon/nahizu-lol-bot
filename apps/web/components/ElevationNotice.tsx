'use client';

import { useState } from 'react';
import { relaunchElevated, useElevation } from '@/lib/elevation';

/**
 * Aviso del push-to-talk: si el juego corre elevado y Nahizu no, Windows (UIPI) bloquea las teclas globales. Se muestra SOLO en ese caso,
 * con un botón que relanza la app como administrador (Windows pide el permiso). Sin juego elevado, o ya elevada, no se ve.
 */
export function ElevationNotice({ compact = false }: { compact?: boolean }) {
  const { status } = useElevation(true, 4000);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  if (!status.needsElevation) return null;
  return (
    <div
      role="alert"
      className={`flex flex-col gap-2 rounded-lg border border-accent/50 bg-accent/10 text-sm ${compact ? 'p-2' : 'p-3'}`}
      data-testid="elevation-notice"
    >
      <p>
        <span className="font-semibold">El juego corre como administrador y Nahizu no.</span>{' '}
        Windows bloquea las teclas (como la de hablar) mientras jugás. Relanzá Nahizu como
        administrador para que funcionen dentro del juego.
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            setError(null);
            const r = await relaunchElevated();
            if (!r.ok) setError(r.error ?? 'No se pudo relanzar.');
            setBusy(false);
          }}
          className="rounded-lg bg-accent px-3 py-1.5 text-sm font-semibold text-bg disabled:opacity-60"
          data-testid="elevation-relaunch"
        >
          Relanzar como administrador
        </button>
        {error && (
          <span className="text-xs text-dim" data-testid="elevation-error">
            {error}
          </span>
        )}
      </div>
    </div>
  );
}
