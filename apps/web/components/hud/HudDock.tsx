'use client';

import type { ReactNode } from 'react';
import { usePersistentState } from '@/lib/usePersistentState';

export interface DockTab {
  id: string;
  label: string;
  /** Punto de atención (hay algo nuevo) sin abrir la pestaña. */
  dot?: boolean;
  node: ReactNode;
}

interface DockState {
  /** `undefined` = automático según el tamaño de la ventana (abierto en pantalla grande, cerrado en compacto). */
  open?: boolean;
  tab?: string;
}

/**
 * Zona de lo secundario del HUD: pestañas plegables con el estado recordado (pestaña activa y abierto/cerrado).
 * Tiene alto máximo y desplaza SU contenido: nunca empuja al ítem principal fuera de la pantalla.
 */
export function HudDock({
  tabs,
  compact,
  defaultTab,
  tall,
}: {
  tabs: DockTab[];
  compact: boolean;
  defaultTab?: string;
  /** La pestaña activa necesita más alto (aumentos de Arena). */
  tall?: boolean;
}) {
  const [state, setState] = usePersistentState<DockState>('hudDock', {});
  if (tabs.length === 0) return null;
  const open = state.open ?? !compact;
  const active =
    tabs.find((t) => t.id === state.tab) ?? tabs.find((t) => t.id === defaultTab) ?? tabs[0]!;
  // La zona se queda con el alto que sobra (el HUD principal nunca cede espacio) y desplaza SU contenido.
  const minH = tall ? 'min-h-[10rem]' : 'min-h-[2.75rem]';
  return (
    <section
      className={`flex flex-col rounded-xl border border-line bg-panel ${open ? `lg:min-h-0 lg:flex-1 ${minH}` : 'shrink-0'}`}
      aria-label="Más información"
      data-testid="hud-dock"
      data-open={open}
    >
      <div className="flex items-center gap-1 px-2 py-1" role="tablist">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={open && active.id === t.id}
            data-testid={`dock-tab-${t.id}`}
            onClick={() => setState({ open: true, tab: t.id })}
            className={`relative rounded-md px-3 py-1 text-sm font-medium ${
              open && active.id === t.id ? 'bg-raised text-ink' : 'text-dim hover:text-ink'
            }`}
          >
            {t.label}
            {t.dot && (
              <span
                className="absolute right-1 top-1 size-1.5 rounded-full bg-accent"
                aria-hidden
              />
            )}
          </button>
        ))}
        <button
          type="button"
          onClick={() => setState({ ...state, open: !open })}
          aria-expanded={open}
          aria-label={open ? 'Plegar información secundaria' : 'Abrir información secundaria'}
          data-testid="dock-toggle"
          className="ml-auto rounded-md px-2 py-1 text-sm text-dim hover:text-ink"
        >
          {open ? '▾' : '▴'}
        </button>
      </div>
      {open && (
        <div
          role="tabpanel"
          className="min-h-0 flex-1 overflow-y-auto px-3 pb-2 max-lg:max-h-72"
          data-testid={`dock-panel-${active.id}`}
        >
          {active.node}
        </div>
      )}
    </section>
  );
}
