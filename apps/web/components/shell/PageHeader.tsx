import type { ReactNode } from 'react';

/** Encabezado de página: título grande («Selección de campeones — Clasificatoria Solo/Dúo») y, a la derecha o debajo, lo que haga falta (línea de bans/picks, temporizador). */
export function PageHeader({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle?: string | null | undefined;
  children?: ReactNode;
}) {
  return (
    <div
      className="flex flex-wrap items-center gap-x-6 gap-y-2 px-4 pb-1 pt-3 sm:px-6"
      data-testid="page-header"
    >
      <div className="flex min-w-0 flex-col">
        <h1
          className="num min-w-0 break-words text-xl font-bold tracking-tight sm:text-2xl"
          data-testid="context-title"
        >
          {title}
        </h1>
        {subtitle && <span className="truncate text-xs text-dim">{subtitle}</span>}
      </div>
      {children && <div className="flex min-w-0 flex-1 items-center gap-3">{children}</div>}
    </div>
  );
}
