import type { ReactNode } from 'react';

export const fmtDate = (ms: number | null | undefined): string =>
  ms
    ? new Date(ms).toLocaleString('es-MX', {
        timeZone: 'America/Argentina/Buenos_Aires',
        dateStyle: 'short',
        timeStyle: 'short',
      })
    : '—';

export function Card({
  title,
  children,
  right,
}: {
  title?: string;
  children: ReactNode;
  right?: ReactNode;
}) {
  return (
    <section className="rounded-xl border border-line bg-panel p-4">
      {(title || right) && (
        <div className="mb-3 flex items-center justify-between gap-2">
          {title && (
            <h2 className="text-sm font-semibold uppercase tracking-wide text-dim">{title}</h2>
          )}
          {right}
        </div>
      )}
      {children}
    </section>
  );
}

export function Stat({
  label,
  value,
  hint,
  tone,
}: {
  label: string;
  value: ReactNode;
  hint?: string;
  tone?: 'ok' | 'bad';
}) {
  return (
    <div className="rounded-xl border border-line bg-panel p-4">
      <div className="text-xs uppercase tracking-wide text-dim">{label}</div>
      <div
        className={`num mt-1 text-2xl font-semibold ${tone === 'bad' ? 'text-bad' : tone === 'ok' ? 'text-ok' : ''}`}
      >
        {value}
      </div>
      {hint && <div className="mt-1 text-xs text-dim">{hint}</div>}
    </div>
  );
}

export function Badge({ children, tone }: { children: ReactNode; tone?: 'ok' | 'bad' | 'accent' }) {
  const c =
    tone === 'ok'
      ? 'text-ok border-ok/40'
      : tone === 'bad'
        ? 'text-bad border-bad/40'
        : tone === 'accent'
          ? 'text-accent border-accent/40'
          : 'text-dim border-line';
  return <span className={`rounded-full border px-2 py-0.5 text-xs ${c}`}>{children}</span>;
}

/** Barra de uso: verde → dorado → rojo según el porcentaje. */
export function Meter({ pct, label }: { pct: number; label?: string }) {
  const c = pct >= 90 ? 'bg-bad' : pct >= 70 ? 'bg-accent' : 'bg-ok';
  return (
    <div
      role="meter"
      aria-valuenow={Math.min(100, pct)}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-label={label}
    >
      <div className="h-2 overflow-hidden rounded-full bg-raised">
        <div className={`h-full ${c}`} style={{ width: `${Math.min(100, pct)}%` }} />
      </div>
    </div>
  );
}

/** Gráfico de barras en SVG (sin librerías): una barra por día, con el valor y el día en el título. */
export function BarChart({
  points,
  height = 90,
  label,
}: {
  points: Array<{ day: string; value: number }>;
  height?: number;
  label: string;
}) {
  const max = Math.max(1, ...points.map((p) => p.value));
  const w = 100 / Math.max(1, points.length);
  return (
    <svg
      viewBox={`0 0 100 ${height}`}
      preserveAspectRatio="none"
      role="img"
      aria-label={label}
      className="w-full"
      style={{ height }}
    >
      {points.map((p, i) => {
        const h = (p.value / max) * (height - 4);
        return (
          <rect
            key={p.day}
            x={i * w + w * 0.12}
            y={height - h}
            width={w * 0.76}
            height={Math.max(h, p.value > 0 ? 1 : 0)}
            className="fill-accent"
            rx="0.6"
          >
            <title>{`${p.day}: ${p.value}`}</title>
          </rect>
        );
      })}
    </svg>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="text-sm text-dim">{children}</p>;
}

export function Notice({ children }: { children: ReactNode }) {
  return (
    <p className="rounded-lg border border-bad/40 bg-bad/10 p-3 text-sm text-bad">{children}</p>
  );
}

/** Bloque gris que late mientras llega el dato (el layout ya está en pantalla). */
export function Skeleton({ className = '' }: { className?: string }) {
  return <div aria-hidden className={`animate-pulse rounded-md bg-raised ${className}`} />;
}

export function CardSkeleton({ title, rows = 3 }: { title?: string; rows?: number }) {
  return (
    <section
      className="rounded-xl border border-line bg-panel p-4"
      aria-busy="true"
      aria-label={title ? `Cargando ${title}` : 'Cargando'}
      data-testid="skeleton"
    >
      {title && (
        <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-dim">{title}</h2>
      )}
      <div className="flex flex-col gap-2">
        {Array.from({ length: rows }, (_, i) => (
          <Skeleton key={i} className={`h-4 ${i % 3 === 2 ? 'w-2/3' : 'w-full'}`} />
        ))}
      </div>
    </section>
  );
}

export function StatSkeleton({ label }: { label: string }) {
  return (
    <div
      className="rounded-xl border border-line bg-panel p-4"
      aria-busy="true"
      data-testid="skeleton"
    >
      <div className="text-xs uppercase tracking-wide text-dim">{label}</div>
      <Skeleton className="mt-2 h-7 w-24" />
      <Skeleton className="mt-2 h-3 w-32" />
    </div>
  );
}
