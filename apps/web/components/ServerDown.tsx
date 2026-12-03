'use client';

import { useEffect, useState } from 'react';
import { isTauri, localServerStatus, openLogDir, type LocalServerStatus } from '@/lib/tauri';

/** Pantalla mientras no hay conexión con el server local: si la app de escritorio sabe por qué no arrancó, lo dice y ofrece abrir los logs. */
export function ServerDown() {
  const [st, setSt] = useState<LocalServerStatus | null>(null);
  useEffect(() => {
    if (!isTauri()) return;
    let alive = true;
    const tick = async () => {
      const s = await localServerStatus();
      if (alive) setSt(s);
    };
    const first = setTimeout(() => void tick(), 4000);
    const t = setInterval(() => void tick(), 3000);
    return () => {
      alive = false;
      clearTimeout(first);
      clearInterval(t);
    };
  }, []);

  if (st?.failed)
    return (
      <div
        className="flex flex-1 flex-col items-start justify-center gap-3 p-12"
        data-testid="server-failed"
      >
        <h2 className="text-4xl font-bold tracking-tight text-bad">
          No pude arrancar el servidor local
        </h2>
        <p className="max-w-2xl text-xl text-dim">{st.failed}</p>
        <button
          type="button"
          onClick={() => void openLogDir()}
          className="rounded-lg border border-line px-4 py-2 font-semibold hover:border-accent hover:text-accent"
          data-testid="server-open-logs"
        >
          Abrir carpeta de logs
        </button>
      </div>
    );
  return (
    <div className="flex flex-1 flex-col items-start justify-center gap-3 p-12">
      <h2 className="text-4xl font-bold tracking-tight">Conectando con el server local…</h2>
      <p className="max-w-2xl text-xl text-dim">
        {isTauri() ? (
          <>Si esto no avanza, cerrá y volvé a abrir la app.</>
        ) : (
          <>
            Si esto no avanza, revisá que el server esté corriendo (<code>pnpm dev</code>).
          </>
        )}
      </p>
    </div>
  );
}
