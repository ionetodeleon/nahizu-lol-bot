import Link from 'next/link';
import type { ReactNode } from 'react';
import { requireAdmin } from '@/lib/auth';

export const dynamic = 'force-dynamic';

const NAV = [
  ['/', 'Inicio'],
  ['/codigos', 'Códigos'],
  ['/proxy', 'Proxy'],
  ['/meta', 'Meta'],
  ['/releases', 'Releases'],
  ['/feedback', 'Feedback'],
  ['/metricas', 'Métricas'],
  ['/auditoria', 'Auditoría'],
] as const;

export default async function PanelLayout({ children }: { children: ReactNode }) {
  const user = await requireAdmin();
  return (
    <div className="mx-auto flex min-h-screen max-w-6xl flex-col gap-4 px-4 py-4 md:flex-row">
      <aside className="flex shrink-0 flex-col gap-2 md:w-44">
        <div className="text-lg font-semibold">
          Nahizu <span className="text-accent">Admin</span>
        </div>
        <nav className="flex flex-wrap gap-1 md:flex-col" aria-label="Secciones">
          {NAV.map(([href, label]) => (
            <Link
              key={href}
              href={href}
              className="rounded-lg px-3 py-1.5 text-sm text-dim hover:bg-raised hover:text-ink"
            >
              {label}
            </Link>
          ))}
        </nav>
        <form action="/api/auth/logout" method="post" className="mt-2 text-xs text-dim">
          {user} · <button className="underline hover:text-ink">Salir</button>
        </form>
      </aside>
      <main className="min-w-0 flex-1">{children}</main>
    </div>
  );
}
