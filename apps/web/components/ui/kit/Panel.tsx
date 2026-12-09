import type { ReactNode } from 'react';

/** Título de sección: mayúsculas chicas, peso medio y barra vertical de acento a la izquierda. */
export function SectionTitle({ children, aside }: { children: ReactNode; aside?: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <h3 className="border-l-[3px] border-accent pl-2 text-xs font-semibold uppercase leading-none tracking-[0.14em] text-ink">
        {children}
      </h3>
      {aside && <div className="text-xs text-dim">{aside}</div>}
    </div>
  );
}

/** Panel con título de sección: el contenedor básico de toda la app. */
export function Panel({
  title,
  aside,
  children,
  className = '',
  testId,
}: {
  title?: ReactNode;
  aside?: ReactNode;
  children: ReactNode;
  className?: string;
  testId?: string;
}) {
  return (
    <section
      className={`flex flex-col gap-2.5 rounded-lg border border-line bg-panel p-3 ${className}`}
      data-testid={testId}
    >
      {title && <SectionTitle aside={aside}>{title}</SectionTitle>}
      {children}
    </section>
  );
}
