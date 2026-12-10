'use client';

import { useState } from 'react';
import { ElevationNotice } from '@/components/ElevationNotice';
import { relaunchElevated, setRunAsAdmin, useElevation } from '@/lib/elevation';

/**
 * Pestaña «Voz y atajos»: opción «Iniciar como administrador» (solo en la app de escritorio de Windows). Es opcional: el instalador y los accesos
 * directos no la piden a todos. Con ella activa, los accesos directos abren la app elevada, que es lo que necesitan las teclas dentro del juego.
 */
export function ElevationSection() {
  const { status, refresh } = useElevation(true, 5000);
  const [msg, setMsg] = useState<string | null>(null);
  if (!status.supported) return null;
  return (
    <section
      className="flex flex-col gap-3 rounded-lg border border-line bg-raised p-3 text-sm"
      data-testid="elevation-section"
    >
      <ElevationNotice />
      <label className="flex items-start gap-3">
        <input
          type="checkbox"
          checked={status.runAsAdmin}
          onChange={async (e) => {
            const n = await setRunAsAdmin(e.target.checked);
            setMsg(
              n === null
                ? 'No pude guardar la opción.'
                : e.target.checked
                  ? 'Listo: desde ahora los accesos directos abren Nahizu como administrador (Windows va a pedir permiso).'
                  : 'Listo: los accesos directos vuelven a abrir Nahizu normal.',
            );
            refresh();
          }}
          className="mt-0.5"
          data-testid="run-as-admin-toggle"
        />
        <span>
          <span className="font-semibold">
            Iniciar como administrador (necesario para hotkeys dentro del juego)
          </span>
          <span className="block text-xs text-dim">
            Si el juego corre como administrador, Windows no deja que una app normal lea tus teclas
            mientras jugás. Con esto Nahizu se abre elevada desde su acceso directo. Es opcional y
            no cambia nada del juego.
          </span>
        </span>
      </label>
      <div className="flex flex-wrap items-center gap-2 text-xs text-dim">
        <span data-testid="elevation-state">
          {status.elevated
            ? 'Ahora mismo: abierta como administrador.'
            : 'Ahora mismo: abierta normal.'}
        </span>
        {!status.elevated && (
          <button
            type="button"
            onClick={async () => {
              const r = await relaunchElevated();
              if (!r.ok) setMsg(r.error ?? 'No se pudo relanzar.');
            }}
            className="rounded-lg border border-line px-2 py-1 font-semibold text-ink"
            data-testid="elevation-relaunch-now"
          >
            Relanzar ahora como administrador
          </button>
        )}
      </div>
      {msg && (
        <p className="text-xs text-dim" data-testid="run-as-admin-msg">
          {msg}
        </p>
      )}
    </section>
  );
}
