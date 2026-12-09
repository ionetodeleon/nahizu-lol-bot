'use client';

import { WHATS_NEW, type NewsItem } from '@/lib/news';
import { Dialog } from './Dialog';

const KIND: Record<NewsItem['kind'], string> = {
  Nuevo: 'border-accent/50 bg-accent/10 text-accent',
  Mejora: 'border-ally/50 bg-ally/10 text-ally',
  Arreglo: 'border-ok/40 bg-ok/10 text-ok',
};

/** Novedades por versión (lo más nuevo arriba). Es solo lectura: no pide nada ni abre tours. */
export function NewsDialog({ seen, onClose }: { seen: string[]; onClose: () => void }) {
  return (
    <Dialog title="Novedades" onClose={onClose} testId="news-dialog">
      <div className="flex flex-col gap-6">
        {WHATS_NEW.map((r, i) => (
          <section key={r.id} aria-label={`Versión ${r.version}`} data-testid={`news-${r.id}`}>
            <header className="mb-2 flex flex-wrap items-baseline gap-x-3">
              <h3 className="text-lg font-bold">Versión {r.version}</h3>
              {i === 0 && !seen.includes(r.id) && (
                <span className="rounded-full bg-accent px-2 py-0.5 text-[10px] font-bold uppercase text-bg">
                  Nueva
                </span>
              )}
              <span className="text-sm text-dim">{r.headline}</span>
            </header>
            <ul className="flex flex-col gap-2.5">
              {r.items.map((it) => (
                <li
                  key={it.title}
                  className="rounded-lg border border-line bg-raised p-3"
                  data-testid="news-item"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`rounded border px-1.5 py-0.5 text-[10px] font-bold uppercase ${KIND[it.kind]}`}
                    >
                      {it.kind}
                    </span>
                    <span className="text-sm font-semibold">{it.title}</span>
                  </div>
                  <p className="mt-1 text-sm text-dim">{it.text}</p>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </Dialog>
  );
}
