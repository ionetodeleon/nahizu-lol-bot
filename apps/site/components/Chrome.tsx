import Link from 'next/link';
import type { ReactNode } from 'react';
import { CONTACT_EMAIL, DISCORD_USER, RIOT_LEGAL } from '@/lib/site';

export function Header() {
  return (
    <header className="sticky top-0 z-20 border-b border-line/60 bg-bg/80 backdrop-blur">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
        <Link href="/" aria-label="Nahizu Sensei, inicio">
          <img
            src="/logo-horizontal.svg"
            alt="Nahizu Sensei"
            className="h-9 w-auto"
            width={180}
            height={36}
          />
        </Link>
        <nav className="flex items-center gap-1 text-sm text-dim sm:gap-3" aria-label="Principal">
          <a className="hidden rounded-md px-2 py-1 hover:text-ink sm:block" href="/#que-hace">
            Qué hace
          </a>
          <a className="hidden rounded-md px-2 py-1 hover:text-ink sm:block" href="/#funciones">
            Funciones
          </a>
          <a className="hidden rounded-md px-2 py-1 hover:text-ink sm:block" href="/#seguridad">
            Seguridad
          </a>
          <a className="rounded-md px-2 py-1 hover:text-ink" href="/#faq">
            Preguntas
          </a>
          <a
            className="rounded-lg bg-accent px-3 py-1.5 font-semibold text-bg hover:brightness-110"
            href="/#descargar"
          >
            Descargar
          </a>
        </nav>
      </div>
    </header>
  );
}

export function Footer() {
  return (
    <footer className="border-t border-line bg-panel/40">
      <div className="mx-auto flex max-w-6xl flex-col gap-6 px-4 py-10 text-sm text-dim sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <img
            src="/logo-horizontal.svg"
            alt="Nahizu Sensei"
            className="h-8 w-auto"
            width={160}
            height={32}
          />
          <ul className="flex flex-wrap gap-x-6 gap-y-2">
            <li>
              <Link className="hover:text-ink" href="/privacidad">
                Política de privacidad
              </Link>
            </li>
            <li>
              <Link className="hover:text-ink" href="/terminos">
                Términos de uso
              </Link>
            </li>
            <li>
              <a className="hover:text-ink" href={`mailto:${CONTACT_EMAIL}`}>
                {CONTACT_EMAIL}
              </a>
            </li>
            <li>
              Discord: <strong className="text-ink">{DISCORD_USER}</strong>
            </li>
          </ul>
        </div>
        <p
          className="max-w-4xl rounded-lg border border-line bg-bg/60 p-4 leading-relaxed"
          data-testid="riot-legal"
        >
          {RIOT_LEGAL}
        </p>
      </div>
    </footer>
  );
}

export function Page({ children }: { children: ReactNode }) {
  return (
    <>
      <Header />
      {children}
      <Footer />
    </>
  );
}
