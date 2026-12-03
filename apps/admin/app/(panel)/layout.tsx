import type { ReactNode } from 'react';
import { NavLinks } from '@/components/NavLinks';
import { requireAdmin } from '@/lib/auth';

export default async function PanelLayout({ children }: { children: ReactNode }) {
  const user = await requireAdmin();
  return (
    <div className="mx-auto flex min-h-screen max-w-6xl flex-col gap-4 px-4 py-4 md:flex-row">
      <aside className="flex shrink-0 flex-col gap-2 md:w-44">
        <div className="text-lg font-semibold">
          Nahizu <span className="text-accent">Admin</span>
        </div>
        <NavLinks />
        <form action="/api/auth/logout" method="post" className="mt-2 text-xs text-dim">
          {user} · <button className="underline hover:text-ink">Salir</button>
        </form>
      </aside>
      <main className="min-w-0 flex-1">{children}</main>
    </div>
  );
}
