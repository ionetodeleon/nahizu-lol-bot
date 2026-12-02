'use client';

import { shortNotes } from '@lolcoach/shared';
import type { AvailableUpdate } from '@/lib/tauri';

/** Aviso de versión nueva (abajo a la derecha): novedades en 2–3 líneas, "Actualizar ahora" y "Más tarde" (se instala sola al cerrar la app). */
export function UpdatePrompt({
  update,
  installing,
  progress,
  error,
  onNow,
  onLater,
}: {
  update: AvailableUpdate;
  installing: boolean;
  progress: number | null;
  error: string | null;
  onNow: () => void;
  onLater: () => void;
}) {
  const notes = shortNotes(update.notes);
  return (
    <div
      role="dialog"
      aria-label="Actualización disponible"
      className="fixed bottom-4 right-4 z-50 flex w-[22rem] max-w-[calc(100vw-2rem)] flex-col gap-3 rounded-2xl border border-accent/60 bg-panel p-4 shadow-2xl"
      data-testid="update-prompt"
    >
      <div>
        <div className="text-xs font-semibold uppercase tracking-[0.14em] text-accent">
          Actualización disponible
        </div>
        <div className="text-lg font-bold">Nahizu Sensei {update.version}</div>
      </div>
      {notes.length > 0 && (
        <ul className="flex flex-col gap-1 text-sm text-dim" data-testid="update-notes">
          {notes.map((n) => (
            <li key={n} className="break-words">
              {n}
            </li>
          ))}
        </ul>
      )}
      {installing ? (
        <div data-testid="update-progress">
          <div className="text-sm text-dim">
            {progress !== null && progress < 100
              ? `Descargando… ${progress}%`
              : 'Instalando… la app se reinicia sola.'}
          </div>
          <div className="mt-2 h-2 overflow-hidden rounded-full bg-line">
            <div
              className="h-full bg-accent transition-[width]"
              style={{ width: `${progress ?? 5}%` }}
            />
          </div>
        </div>
      ) : (
        <>
          {error && (
            <p className="text-sm text-bad" role="alert" data-testid="update-error">
              ✕ {error}
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={onNow}
              className="rounded-lg bg-accent px-4 py-2 font-semibold text-bg hover:opacity-90"
              data-testid="update-now"
            >
              Actualizar ahora
            </button>
            <button
              type="button"
              onClick={onLater}
              className="rounded-lg border border-line px-4 py-2 font-semibold hover:border-accent"
              data-testid="update-later"
            >
              Más tarde
            </button>
          </div>
          <p className="text-xs text-dim">Con «Más tarde» se instala sola al cerrar la app.</p>
        </>
      )}
    </div>
  );
}
