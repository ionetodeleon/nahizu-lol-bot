'use client';

import { useState } from 'react';
import type { PatchChange, PatchSummary } from '@lolcoach/shared';
import type { DdragonMaps } from '@/lib/useDdragon';
import { GameImage } from '@/components/ui/GameImage';

const KIND: Record<PatchChange['kind'], string> = {
  champion: 'Campeones',
  item: 'Ítems',
  rune: 'Runas',
};

function Icon({ c, maps }: { c: PatchChange; maps: DdragonMaps }) {
  const name =
    c.kind === 'champion'
      ? maps.champions.get(c.id)?.name
      : c.kind === 'item'
        ? maps.items.get(c.id)?.name
        : maps.runes.get(c.id)?.name;
  const src =
    c.kind === 'champion'
      ? maps.champions.get(c.id)?.icon
      : c.kind === 'item'
        ? maps.items.get(c.id)?.icon
        : maps.runes.get(c.id)?.icon;
  return src ? (
    <GameImage src={src} alt={name ?? ''} className="size-9 rounded-lg border border-line" />
  ) : (
    <span className="size-9 rounded-lg border border-dashed border-line" aria-hidden="true" />
  );
}

/** Resumen del parche: lo que cambió desde el anterior, con lo que te afecta primero (tus campeones, tus ítems, tus runas). */
export function PatchScreen({
  summary,
  maps,
}: {
  summary: PatchSummary | null | undefined;
  maps: DdragonMaps;
}) {
  const [onlyMine, setOnlyMine] = useState(false);
  if (summary === undefined)
    return (
      <div className="flex flex-col gap-3 p-3 sm:p-6" aria-busy="true">
        <div className="skeleton h-10 w-1/2" />
        <div className="skeleton h-24" />
        <div className="skeleton h-24" />
      </div>
    );
  if (summary === null)
    return (
      <p className="p-6 text-base text-dim" data-testid="patch-empty">
        Todavía no tengo un parche anterior para comparar: cuando salga el próximo, acá vas a ver
        qué cambió y qué te afecta.
      </p>
    );
  const shown = summary.changes.filter((c) => !onlyMine || c.mine);
  return (
    <div className="flex flex-col gap-4 p-3 sm:p-6" data-testid="patch-screen">
      <header className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
        <h2 className="text-3xl font-bold tracking-tight">Parche {summary.to}</h2>
        <span className="text-dim">
          contra el {summary.from} ·{' '}
          <strong className="text-ink" data-testid="patch-mine-count">
            {summary.mineCount}{' '}
            {summary.mineCount === 1 ? 'cambio te afecta' : 'cambios te afectan'}
          </strong>
        </span>
        <label className="ml-auto flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={onlyMine}
            onChange={(e) => setOnlyMine(e.target.checked)}
          />
          Solo lo que me afecta
        </label>
      </header>

      {summary.impact.length > 0 && (
        <section
          className="rounded-2xl border border-line bg-panel p-4"
          aria-label="Impacto real"
          data-testid="patch-impact"
        >
          <h3 className="mb-2 text-sm font-semibold uppercase tracking-[0.14em] text-dim">
            Impacto real en la meta
          </h3>
          <ul className="grid gap-1.5 sm:grid-cols-2">
            {summary.impact.map((i) => {
              const d = i.to - i.from;
              return (
                <li key={i.championId} className="num flex items-center gap-2 text-sm">
                  <span className="font-semibold">{i.name}</span>
                  <span className="text-dim">
                    winrate {i.from.toLocaleString('es-AR')} % → {i.to.toLocaleString('es-AR')} %
                  </span>
                  <span className={d >= 0 ? 'text-ok' : 'text-bad'}>
                    ({d > 0 ? '+' : ''}
                    {(Math.round(d * 10) / 10).toLocaleString('es-AR')})
                  </span>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {shown.length === 0 ? (
        <p className="text-base text-dim">
          {summary.changes.length === 0
            ? 'No encontré diferencias en campeones, ítems ni runas.'
            : 'Ninguno de los cambios te afecta: desmarcá el filtro para ver todos.'}
        </p>
      ) : (
        (['champion', 'item', 'rune'] as const).map((kind) => {
          const list = shown.filter((c) => c.kind === kind);
          if (list.length === 0) return null;
          return (
            <section key={kind} aria-label={KIND[kind]}>
              <h3 className="mb-2 text-sm font-semibold uppercase tracking-[0.14em] text-dim">
                {KIND[kind]} ({list.length})
              </h3>
              <ul className="flex flex-col gap-2">
                {list.map((c) => (
                  <li
                    key={`${c.kind}-${c.id}`}
                    className={`flex gap-3 rounded-xl border px-3 py-2.5 ${c.mine ? 'border-accent/60 bg-accent/10' : 'border-line bg-panel'}`}
                    data-testid="patch-change"
                  >
                    <Icon c={c} maps={maps} />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 font-semibold">
                        {c.name}
                        {c.mine && (
                          <span className="rounded-full border border-accent/60 px-2 py-0.5 text-xs text-accent">
                            Te afecta
                          </span>
                        )}
                      </div>
                      <ul className="text-sm text-dim">
                        {c.lines.map((l, i) => (
                          <li key={i} className="num">
                            {l}
                          </li>
                        ))}
                      </ul>
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          );
        })
      )}
    </div>
  );
}
