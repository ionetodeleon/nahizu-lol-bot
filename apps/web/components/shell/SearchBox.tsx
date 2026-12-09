'use client';

import { useId, useMemo, useState } from 'react';
import type { Champion } from '@lolcoach/shared';

/**
 * Buscador de la barra superior: «Buscar un invocador o campeón…». Ofrece campeones mientras escribís (Enter abre el explorador filtrado)
 * y, si el texto parece un Riot ID, queda para el perfil de jugadores (Parte 4). La región es la de la cuenta (informativa).
 */
export function SearchBox({
  champions,
  region,
  onSearch,
}: {
  champions: ReadonlyMap<number, Champion>;
  region: string;
  onSearch: (query: string) => void;
}) {
  const [q, setQ] = useState('');
  const id = useId();
  const hits = useMemo(() => {
    const needle = q.trim().toLowerCase();
    if (needle.length < 2) return [];
    return [...champions.values()].filter((c) => c.name.toLowerCase().includes(needle)).slice(0, 6);
  }, [q, champions]);
  const go = (text: string) => {
    onSearch(text.trim());
    setQ('');
  };
  return (
    <div className="relative w-full max-w-md" role="search">
      <label htmlFor={id} className="sr-only">
        Buscar un invocador o campeón
      </label>
      <div className="flex items-center gap-2 rounded-lg border border-line bg-panel2 px-3 py-1.5 focus-within:border-accent/60">
        <svg
          viewBox="0 0 24 24"
          className="size-4 text-dim"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          aria-hidden
        >
          <circle cx="11" cy="11" r="6.5" />
          <path d="M16 16l4 4" strokeLinecap="round" />
        </svg>
        <input
          id={id}
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && q.trim()) go(q);
            if (e.key === 'Escape') setQ('');
          }}
          placeholder="Buscar un invocador o campeón…"
          autoComplete="off"
          data-testid="global-search"
          className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-dim"
        />
        <span
          className="rounded bg-accent px-1.5 py-0.5 text-[10px] font-bold text-bg"
          title="Región de tu cuenta"
          data-testid="search-region"
        >
          {region}
        </span>
      </div>
      {hits.length > 0 && (
        <ul
          className="absolute left-0 right-0 top-full z-40 mt-1 overflow-hidden rounded-lg border border-line bg-raised shadow-xl"
          role="listbox"
          data-testid="search-hits"
        >
          {hits.map((c) => (
            <li key={c.key}>
              <button
                type="button"
                role="option"
                aria-selected={false}
                onClick={() => go(c.name)}
                className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-sm hover:bg-panel2"
              >
                <img src={c.icon} alt="" className="size-6 rounded" />
                {c.name}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
