'use client';

import { useEffect, useMemo, useState } from 'react';
import { cardModel, type PostGameAnalysis } from '@lolcoach/shared';
import { useToast } from '@/components/ui/Toast';
import { splashUrl } from '@/lib/format';
import { CARD_SIZE, renderShareCard, type CardFormat } from '@/lib/shareCard';
import type { DdragonMaps } from '@/lib/useDdragon';

/** Tarjeta de fin de partida para compartir: se dibuja en este equipo (no se sube nada). Copiar, guardar PNG o compartir. */
export function ShareCard({
  analysis,
  maps,
  riotId,
}: {
  analysis: PostGameAnalysis;
  maps: DdragonMaps;
  riotId: string | null;
}) {
  const { toast } = useToast();
  const [format, setFormat] = useState<CardFormat>('story');
  const [showName, setShowName] = useState(false);
  const [blob, setBlob] = useState<Blob | null>(null);
  const [url, setUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState(true);
  const model = useMemo(
    () => cardModel(analysis, { showName, name: riotId }),
    [analysis, showName, riotId],
  );
  const champ = [...maps.champions.values()].find((c) => c.name === analysis.championName);

  useEffect(() => {
    let live = true;
    setBusy(true);
    void renderShareCard(model, {
      format,
      splashUrl: champ ? splashUrl(champ.id) : undefined,
      itemIcons: model.itemIds.map((id) => maps.items.get(id)?.icon),
    })
      .then((b) => {
        if (!live) return;
        setBlob(b);
        setUrl((old) => {
          if (old) URL.revokeObjectURL(old);
          return URL.createObjectURL(b);
        });
      })
      .catch(() => live && toast('error', 'No pude armar la imagen. Probá de nuevo.'))
      .finally(() => live && setBusy(false));
    return () => {
      live = false;
    };
  }, [model, format, champ?.id, maps.items.size]);

  const file = () =>
    new File([blob!], `nahizu-${analysis.championName.toLowerCase()}.png`, { type: 'image/png' });
  const canShare =
    typeof navigator !== 'undefined' &&
    !!navigator.canShare &&
    blob &&
    navigator.canShare({ files: [file()] });
  const { w, h } = CARD_SIZE[format];

  return (
    <section
      className="rounded-2xl border border-line bg-panel p-4 sm:p-5"
      aria-label="Tarjeta para compartir"
      data-testid="share-card"
    >
      <h3 className="mb-3 text-sm font-semibold uppercase tracking-[0.14em] text-dim">Compartir</h3>
      <div className="flex flex-wrap gap-5">
        <div
          className="relative w-56 shrink-0 overflow-hidden rounded-xl border border-line bg-bg"
          style={{ aspectRatio: `${w} / ${h}` }}
        >
          {busy && <div className="skeleton absolute inset-0" aria-busy="true" />}
          {url && (
            <img
              src={url}
              alt="Vista previa de la tarjeta"
              className="size-full object-cover"
              data-testid="share-preview"
            />
          )}
        </div>
        <div className="flex min-w-48 flex-1 flex-col gap-3">
          <div className="flex gap-2" role="group" aria-label="Formato">
            {(
              [
                ['story', '1080×1350 (historias)'],
                ['square', '1080×1080 (cuadrada)'],
              ] as const
            ).map(([f, label]) => (
              <button
                key={f}
                type="button"
                aria-pressed={format === f}
                onClick={() => setFormat(f)}
                className={`rounded-lg border px-3 py-1.5 text-sm ${format === f ? 'border-accent/60 bg-accent/10 text-accent' : 'border-line text-dim hover:text-ink'}`}
              >
                {label}
              </button>
            ))}
          </div>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={showName}
              disabled={!riotId}
              onChange={(e) => setShowName(e.target.checked)}
              data-testid="share-name"
            />
            Mostrar mi Riot ID {riotId ? '' : '(no disponible)'}
          </label>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={!blob}
              onClick={async () => {
                try {
                  await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob! })]);
                  toast('ok', 'Imagen copiada: pegala en WhatsApp o donde quieras.');
                } catch {
                  toast('error', 'Tu navegador no deja copiar la imagen. Probá con «Guardar PNG».');
                }
              }}
              className="rounded-lg border border-line px-4 py-2 text-sm font-semibold hover:border-accent"
              data-testid="share-copy"
            >
              Copiar imagen
            </button>
            <button
              type="button"
              disabled={!blob}
              onClick={() => {
                const a = document.createElement('a');
                a.href = url!;
                a.download = file().name;
                a.click();
                toast('ok', 'PNG guardado.');
              }}
              className="rounded-lg border border-line px-4 py-2 text-sm font-semibold hover:border-accent"
              data-testid="share-save"
            >
              Guardar PNG
            </button>
            {canShare && (
              <button
                type="button"
                onClick={() =>
                  void navigator.share({ files: [file()], title: 'Mi partida' }).catch(() => {})
                }
                className="rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-bg hover:opacity-90"
                data-testid="share-share"
              >
                Compartir…
              </button>
            )}
          </div>
          <p className="text-xs text-dim">
            Se genera acá, en tu equipo: no se sube nada. Sin tu Riot ID salvo que lo pidas.
          </p>
        </div>
      </div>
    </section>
  );
}
