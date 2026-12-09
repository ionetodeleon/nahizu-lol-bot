'use client';

import type { ReactNode } from 'react';

export type SectionId = 'live' | 'home' | 'champions' | 'patch' | 'history';

const ICONS: Record<SectionId | 'settings' | 'about', ReactNode> = {
  live: <path d="M4 6h16v10H4zM9 20h6M12 16v4M10 9l4 2-4 2z" />,
  home: <path d="M4 11l8-7 8 7M6 10v9h4v-5h4v5h4v-9" />,
  champions: <path d="M12 3l2.5 5.2 5.7.8-4.1 4 1 5.7L12 16l-5.1 2.7 1-5.7-4.1-4 5.7-.8z" />,
  patch: <path d="M7 4h10v16H7zM10 8h4M10 12h4M10 16h2" />,
  history: <path d="M12 7v5l3 2M4.5 12a7.5 7.5 0 107.5-7.5H9M9 2L6 4.5 9 7" />,
  settings: (
    <path d="M12 8.5a3.5 3.5 0 100 7 3.5 3.5 0 000-7zM19.4 13a7.6 7.6 0 000-2l2-1.6-2-3.4-2.4 1a7.6 7.6 0 00-1.7-1L15 3.3h-4l-.3 2.7a7.6 7.6 0 00-1.7 1l-2.4-1-2 3.4 2 1.6a7.6 7.6 0 000 2l-2 1.6 2 3.4 2.4-1a7.6 7.6 0 001.7 1l.3 2.7h4l.3-2.7a7.6 7.6 0 001.7-1l2.4 1 2-3.4z" />
  ),
  about: <path d="M12 3a9 9 0 100 18 9 9 0 000-18zM12 11v6M12 7.5v.5" />,
};

export interface NavItem {
  id: SectionId;
  label: string;
  testId: string;
  /** Punto de atención (p. ej. novedades del parche). */
  dot?: boolean;
}

function Icon({ id }: { id: SectionId | 'settings' | 'about' }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className="size-[22px]"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      {ICONS[id]}
    </svg>
  );
}

function RailButton({
  label,
  active,
  onClick,
  testId,
  dot,
  children,
}: {
  label: string;
  active?: boolean;
  onClick: () => void;
  testId: string;
  dot?: boolean;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      aria-current={active ? 'page' : undefined}
      data-testid={testId}
      className={`group relative grid size-11 place-items-center rounded-lg transition-colors ${
        active ? 'bg-accent/15 text-accent' : 'text-dim hover:bg-panel2 hover:text-ink'
      }`}
    >
      {active && (
        <span
          className="absolute -left-px top-2 hidden h-7 w-[3px] rounded-r bg-accent lg:block"
          aria-hidden
        />
      )}
      {children}
      {dot && <span className="absolute right-2 top-2 size-2 rounded-full bg-accent" aria-hidden />}
      <span
        role="tooltip"
        className="pointer-events-none absolute z-50 hidden whitespace-nowrap rounded-md border border-line bg-raised px-2 py-1 text-xs font-medium text-ink shadow-lg group-hover:block group-focus-visible:block max-lg:bottom-full max-lg:mb-1 lg:left-full lg:ml-2"
      >
        {label}
      </span>
    </button>
  );
}

/**
 * Barra lateral fija con íconos (tooltip con el nombre). En pantallas chicas pasa abajo como barra horizontal.
 * El ítem de la fase actual se resalta solo (lo decide `active`), pero se puede ir a cualquier sección y volver.
 */
export function Sidebar({
  items,
  active,
  onSelect,
  onOpenSettings,
  onOpenAbout,
}: {
  items: ReadonlyArray<NavItem>;
  active: SectionId;
  onSelect: (id: SectionId) => void;
  onOpenSettings: () => void;
  onOpenAbout: () => void;
}) {
  return (
    <nav
      aria-label="Secciones"
      data-testid="view-tabs"
      className="flex shrink-0 items-center justify-around gap-1 border-t border-line bg-panel px-2 py-1 lg:w-16 lg:flex-col lg:justify-start lg:gap-1.5 lg:border-r lg:border-t-0 lg:px-0 lg:py-3"
    >
      <img
        src="/icon-b.svg"
        alt="Nahizu Sensei"
        title="Nahizu Sensei"
        width={32}
        height={32}
        className="mb-2 hidden size-8 lg:block"
      />
      {items.map((it) => (
        <RailButton
          key={it.id}
          label={it.label}
          active={active === it.id}
          onClick={() => onSelect(it.id)}
          testId={it.testId}
          {...(it.dot ? { dot: true } : {})}
        >
          <Icon id={it.id} />
        </RailButton>
      ))}
      <div className="hidden flex-1 lg:block" />
      <RailButton label="Configuración" onClick={onOpenSettings} testId="nav-settings">
        <Icon id="settings" />
      </RailButton>
      <RailButton label="Acerca de" onClick={onOpenAbout} testId="nav-about">
        <Icon id="about" />
      </RailButton>
    </nav>
  );
}
