'use client';

import { useEffect, useRef, useState } from 'react';
import { CHAPTERS, NEWS } from '@/lib/tour/chapters';
import { searchHelp } from '@/lib/tour/search';
import { startTour } from '@/lib/tour/tourStore';

/** Menú «?» Ayuda: capítulos del tour para reabrir y un buscador («¿cómo importo runas?»). */
export function HelpMenu({ onClose }: { onClose: () => void }) {
  const [q, setQ] = useState('');
  const ref = useRef<HTMLDivElement>(null);
  const hits = q.trim() ? searchHelp(q) : [];
  useEffect(() => {
    const on = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    const click = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose();
    };
    window.addEventListener('keydown', on);
    window.addEventListener('mousedown', click);
    return () => {
      window.removeEventListener('keydown', on);
      window.removeEventListener('mousedown', click);
    };
  }, [onClose]);
  const go = (chapterId: string, stepId?: string) => {
    onClose();
    startTour('chapter', stepId ? { chapterId, stepId } : { chapterId });
  };
  return (
    <div
      ref={ref}
      role="dialog"
      aria-label="Ayuda"
      className="absolute right-0 top-10 z-[80] flex max-h-[calc(100vh-4rem)] w-[min(380px,calc(100vw-24px))] flex-col gap-2 overflow-y-auto rounded-xl border border-line bg-raised p-3 text-sm shadow-2xl"
      data-testid="help-menu"
    >
      <input
        type="search"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="¿Cómo importo runas?"
        aria-label="Buscar en la ayuda"
        className="rounded-lg border border-line bg-panel px-3 py-1.5"
        data-testid="help-search"
        autoFocus
      />
      {q.trim() ? (
        hits.length > 0 ? (
          <ul className="flex flex-col gap-1" data-testid="help-results">
            {hits.map((h) => (
              <li key={`${h.chapterId}/${h.step.id}`}>
                <button
                  type="button"
                  onClick={() => go(h.chapterId, h.step.id)}
                  className="w-full rounded-lg border border-line px-3 py-1.5 text-left hover:border-accent"
                  data-testid="help-result"
                >
                  <span className="block font-semibold">{h.step.title}</span>
                  <span className="block text-xs text-dim">{h.chapterTitle}</span>
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-dim" data-testid="help-empty">
            No encontré nada. Probá con otras palabras, como «runas», «voz» o «celular».
          </p>
        )
      ) : (
        <>
          <ul className="flex flex-col gap-1" data-testid="help-chapters">
            {CHAPTERS.filter((c) => c.id !== 'checklist').map((c, i) => (
              <li key={c.id}>
                <button
                  type="button"
                  onClick={() => go(c.id)}
                  className="w-full rounded-lg border border-line px-3 py-1.5 text-left hover:border-accent"
                  data-testid={`help-chapter-${c.id}`}
                >
                  <span className="num mr-2 text-dim">{i + 1}.</span>
                  {c.title}
                </button>
              </li>
            ))}
          </ul>
          <div className="flex flex-wrap gap-2 border-t border-line pt-2">
            <button
              type="button"
              onClick={() => {
                onClose();
                startTour('full');
              }}
              className="rounded-lg bg-accent px-3 py-1 font-semibold text-bg"
              data-testid="help-full"
            >
              Ver todo el tour
            </button>
            {NEWS.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  startTour('news');
                }}
                className="rounded-lg border border-line px-3 py-1"
                data-testid="help-news"
              >
                Novedades
              </button>
            )}
          </div>
        </>
      )}
    </div>
  );
}
