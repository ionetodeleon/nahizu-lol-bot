'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { getNoticeMs, PausableTimer } from '@/lib/noticeTiming';

type Kind = 'ok' | 'error' | 'info';
interface ToastItem {
  id: number;
  kind: Kind;
  text: string;
}
interface ToastApi {
  /** Aviso corto: se va solo (Configuración → Avisos, 3 s por defecto). */
  toast: (kind: Kind, text: string, opts?: { sticky?: boolean }) => void;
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
  // Un solo aviso a la vez: el nuevo reemplaza al anterior (nunca se apilan). Se cierra solo (3 s por defecto), el mouse encima pausa
  // la cuenta y se puede cerrar antes con un click o la ✕. `sticky` es para lo que pide una decisión del usuario.
  const [item, setItem] = useState<ToastItem | null>(null);
  const seq = useRef(0);
  const timer = useRef<PausableTimer | null>(null);
  const dismiss = useCallback(() => {
    timer.current?.cancel();
    timer.current = null;
    setItem(null);
  }, []);
  const toast = useCallback((kind: Kind, text: string, opts?: { sticky?: boolean }) => {
    timer.current?.cancel();
    const id = ++seq.current;
    setItem({ id, kind, text });
    timer.current = opts?.sticky
      ? null
      : new PausableTimer(getNoticeMs(), () => setItem((cur) => (cur?.id === id ? null : cur)));
  }, []);
  useEffect(() => () => timer.current?.cancel(), []);
  const items = item ? [item] : [];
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
            onMouseEnter={() => timer.current?.pause()}
            onMouseLeave={() => timer.current?.resume()}
            onClick={dismiss}
          >
            <span aria-hidden="true" className="font-bold">
              {ICON[t.kind]}
            </span>
            <span className="min-w-0 flex-1 text-ink">{t.text}</span>
            <button
              type="button"
              onClick={dismiss}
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
