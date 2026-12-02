'use client';

import { friendlyError } from '@/lib/errors';
import { useState } from 'react';
import { checkForUpdate } from '@/lib/tauri';

/** Pantalla bloqueante: la versión instalada es más vieja que la mínima que acepta el proxy. Un solo botón. */
export function UpgradeRequired({
  minVersion,
  current,
}: {
  minVersion?: string | null;
  current?: string | null;
}) {
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);
  const [note, setNote] = useState<string | null>(null);

  const update = async () => {
    setBusy(true);
    setNote(null);
    try {
      const u = await checkForUpdate();
      if (!u) {
        setNote(
          'No encontré la actualización todavía. Probá de nuevo en unos minutos o volvé a bajar el instalador.',
        );
        setBusy(false);
        return;
      }
      await u.install(setProgress);
    } catch (err) {
      setNote(
        friendlyError(
          err,
          'No pude instalar la actualización. Probá de nuevo; si sigue igual, bajá el instalador desde la página de releases.',
        ),
      );
      setBusy(false);
    }
  };

  return (
    <main
      className="flex min-h-screen items-center justify-center p-4"
      data-testid="upgrade-required"
    >
      <div className="flex w-full max-w-md flex-col gap-5 rounded-2xl border border-accent/60 bg-panel p-6 text-center sm:p-8">
        <img src="/logo-horizontal.svg" alt="Nahizu Sensei" className="mx-auto h-14 w-auto" />
        <h1 className="text-2xl font-bold tracking-tight">
          Actualizá para seguir usando Nahizu Sensei
        </h1>
        {(minVersion || current) && (
          <p className="num text-sm text-dim">
            {current ? `Tenés la ${current}` : ''}
            {current && minVersion ? ' · ' : ''}
            {minVersion ? `hace falta la ${minVersion} o más nueva` : ''}
          </p>
        )}
        <button
          type="button"
          onClick={() => void update()}
          disabled={busy}
          className="rounded-lg bg-accent px-5 py-3 font-semibold text-bg hover:opacity-90 disabled:opacity-60"
          data-testid="upgrade-button"
        >
          {busy
            ? progress !== null && progress < 100
              ? `Descargando… ${progress}%`
              : 'Actualizando…'
            : 'Actualizar'}
        </button>
        {note && (
          <p className="text-sm text-bad" role="alert" data-testid="upgrade-note">
            {note}
          </p>
        )}
      </div>
    </main>
  );
}
