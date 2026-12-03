'use client';

import Link, { useLinkStatus } from 'next/link';
import { usePathname } from 'next/navigation';
import { Spinner } from './SubmitButton';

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

/** Muestra un spinner en el enlace mientras se carga esa sección. */
function Pending() {
  const { pending } = useLinkStatus();
  return pending ? <Spinner /> : null;
}

/** Menú: resalta la sección actual y da feedback apenas se hace click (antes de que lleguen los datos). */
export function NavLinks() {
  const path = usePathname();
  return (
    <nav className="flex flex-wrap gap-1 md:flex-col" aria-label="Secciones">
      {NAV.map(([href, label]) => {
        const active = href === '/' ? path === '/' : path.startsWith(href);
        return (
          <Link
            key={href}
            href={href}
            aria-current={active ? 'page' : undefined}
            className={`flex items-center justify-between gap-2 rounded-lg px-3 py-1.5 text-sm hover:bg-raised hover:text-ink ${active ? 'bg-raised text-ink' : 'text-dim'}`}
          >
            {label}
            <Pending />
          </Link>
        );
      })}
    </nav>
  );
}
