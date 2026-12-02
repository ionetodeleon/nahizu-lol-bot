'use client';

import { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react';

type Kind = 'ok' | 'error' | 'info';
interface ToastItem {
  id: number;
  kind: Kind;
  text: string;
}
interface ToastApi {
  /** Aviso corto (se va solo). Los errores duran más y dicen qué hacer. */
  toast: (kind: Kind, text: string) => void;
}

const Ctx = createContext<ToastApi>({ toast: () => {} });
export const useToast = (): ToastApi => useContext(Ctx);

const ICON: Record<Kind, string> = { ok: '✓', error: '✕', info: 'ℹ' };
const COLOR: Record<Kind, string> = {
  ok: 'border-ok/50 text-ok',
  error: 'border-bad/60 text-bad',
  info: 'border-line text-dim',
};

/** Avisos de éxito/error de las acciones (Importar, Buscar ahora, Guardar…): aparecen abajo, se leen con lector de pantalla y se cierran con ✕. */
export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const seq = useRef(0);
  const dismiss = useCallback((id: number) => setItems((l) => l.filter((t) => t.id !== id)), []);
  const toast = useCallback(
    (kind: Kind, text: string) => {
      const id = ++seq.current;
      setItems((l) => [...l.slice(-3), { id, kind, text }]);
      setTimeout(() => dismiss(id), kind === 'error' ? 8000 : 4000);
    },
    [dismiss],
  );
  const api = useMemo(() => ({ toast }), [toast]);
  return (
    <Ctx.Provider value={api}>
      {children}
      <div
        className="pointer-events-none fixed inset-x-0 bottom-4 z-[90] flex flex-col items-center gap-2 px-4"
        role="region"
        aria-label="Avisos"
        data-testid="toasts"
      >
        {items.map((t) => (
          <div
            key={t.id}
            role={t.kind === 'error' ? 'alert' : 'status'}
            className={`toast-in pointer-events-auto flex max-w-xl items-start gap-3 rounded-xl border bg-raised px-4 py-2.5 text-sm shadow-2xl ${COLOR[t.kind]}`}
            data-testid={`toast-${t.kind}`}
          >
            <span aria-hidden="true" className="font-bold">
              {ICON[t.kind]}
            </span>
            <span className="min-w-0 flex-1 text-ink">{t.text}</span>
            <button
              type="button"
              onClick={() => dismiss(t.id)}
              aria-label="Cerrar aviso"
              className="-my-1 -mr-2 grid place-items-center rounded-md px-2 text-dim hover:text-ink"
            >
              ✕
            </button>
          </div>
        ))}
      </div>
    </Ctx.Provider>
  );
}
