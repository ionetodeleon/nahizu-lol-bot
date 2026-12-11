'use client';

import { useEffect, useState } from 'react';
import {
  META_SITES,
  metaUrl,
  openMeta,
  openMetaInBrowser,
  readMetaOnTop,
  saveMetaOnTop,
  type MetaSite,
} from '@/lib/metaSites';
import { isTauri } from '@/lib/tauri';

/**
 * Botones «MetaSRC» y «U.GG»: abren la página del campeón y rol en una ventana aparte de la app (no un iframe). Esa ventana solo muestra la página:
 * no tiene acceso a la app ni la app lee su contenido. Si no carga, queda el botón «Abrir en el navegador».
 */
export function MetaLinks({
  champion,
  position,
}: {
  champion: { id?: string | undefined; name: string };
  position?: string | null | undefined;
}) {
  const [onTop, setOnTop] = useState(false);
  const [last, setLast] = useState<{ site: MetaSite; url: string } | null>(null);
  const [slow, setSlow] = useState(false);
  useEffect(() => setOnTop(readMetaOnTop()), []);
  useEffect(() => {
    if (!isTauri()) return;
    let off: (() => void) | null = null;
    let dead = false;
    void import('@tauri-apps/api/event').then(async ({ listen }) => {
      const u = await listen<{ state: string }>('meta-site-status', ({ payload }) =>
        setSlow(payload.state === 'timeout'),
      );
      if (dead) u();
      else off = u;
    });
    return () => {
      dead = true;
      off?.();
    };
  }, []);

  const open = (site: MetaSite) => {
    const url = metaUrl(site, champion, position);
    setLast({ site, url });
    setSlow(false);
    void openMeta(url);
  };
  return (
    <div className="flex flex-col gap-1.5" data-testid="meta-links">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm text-dim">Ver {champion.name} en:</span>
        {(Object.keys(META_SITES) as MetaSite[]).map((s) => (
          <button
            key={s}
            type="button"
            onClick={() => open(s)}
            className="rounded-lg border border-line px-3 py-1 text-sm hover:border-accent"
            data-testid={`meta-open-${s}`}
            data-tip={`Abre la página de ${champion.name}${position ? ' en su rol' : ''} en ${META_SITES[s].label}, en una ventana aparte`}
          >
            {META_SITES[s].label}
          </button>
        ))}
        {isTauri() && (
          <label className="flex items-center gap-1.5 text-sm text-dim">
            <input
              type="checkbox"
              checked={onTop}
              onChange={(e) => {
                setOnTop(e.target.checked);
                void saveMetaOnTop(e.target.checked);
              }}
              data-testid="meta-on-top"
            />
            Siempre visible
          </label>
        )}
      </div>
      {last && (
        <p className="text-xs text-dim" data-testid="meta-fallback">
          {slow ? 'No terminó de cargar. ' : '¿No carga? '}
          <button
            type="button"
            className={`underline hover:text-accent ${slow ? 'font-semibold text-accent' : ''}`}
            onClick={() => void openMetaInBrowser(last.url)}
            data-testid="meta-open-browser"
          >
            Abrir en el navegador
          </button>
        </p>
      )}
    </div>
  );
}
