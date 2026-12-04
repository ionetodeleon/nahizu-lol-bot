'use client';

import { useState } from 'react';
import { clock, type Finding, type PostGameAnalysis } from '@lolcoach/shared';
import { num } from '@/lib/format';
import type { DdragonMaps } from '@/lib/useDdragon';
import { ShareCard } from './ShareCard';
import { useHud } from '@/lib/useHud';
import { usePostGame, type PostGameListItem } from '@/lib/usePostGame';
import { GameImage } from '@/components/ui/GameImage';

const mmss = (s: number) => clock(s);

function Card({
  title,
  children,
  testId,
}: {
  title: string;
  children: React.ReactNode;
  testId?: string;
}) {
  return (
    <section className="rounded-2xl border border-line bg-panel p-4 sm:p-5" data-testid={testId}>
      <h3 className="mb-3 text-sm font-semibold uppercase tracking-[0.14em] text-dim">{title}</h3>
      {children}
    </section>
  );
}

function Points({ items }: { items: readonly Finding[] }) {
  return (
    <ol className="flex flex-col gap-3">
      {items.map((p, i) => (
        <li key={i} className="flex gap-3" data-testid="pg-point">
          <span
            className={`num grid size-7 shrink-0 place-items-center rounded-full border text-sm font-bold ${
              p.kind === 'bad' ? 'border-bad/60 text-bad' : 'border-ok/60 text-ok'
            }`}
            aria-hidden="true"
          >
            {i + 1}
          </span>
          <p className="text-base">{p.text}</p>
        </li>
      ))}
    </ol>
  );
}

/** CS por minuto contra la referencia (SVG simple, sin librerías). */
function CsChart({ a }: { a: PostGameAnalysis }) {
  const pts = a.series;
  if (pts.length < 2) return null;
  const W = 520;
  const H = 150;
  const maxCs = Math.max(...pts.map((p) => Math.max(p.cs, p.csRef ?? 0)), 1);
  const maxMin = pts.at(-1)!.minute || 1;
  const x = (m: number) => 8 + (m / maxMin) * (W - 16);
  const y = (v: number) => H - 14 - (v / maxCs) * (H - 28);
  const line = (f: (p: (typeof pts)[number]) => number | null) =>
    pts
      .map((p) => [p, f(p)] as const)
      .filter(([, v]) => v !== null)
      .map(([p, v], i) => `${i === 0 ? 'M' : 'L'}${x(p.minute).toFixed(1)},${y(v!).toFixed(1)}`)
      .join(' ');
  return (
    <figure className="flex flex-col gap-2" data-testid="pg-chart">
      <svg
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label="CS por minuto contra la referencia"
        className="w-full"
      >
        <path
          d={line((p) => p.csRef)}
          fill="none"
          stroke="var(--color-dim)"
          strokeWidth="2"
          strokeDasharray="5 4"
        />
        <path d={line((p) => p.cs)} fill="none" stroke="var(--color-accent)" strokeWidth="2.5" />
        <text x="8" y="12" fontSize="11" fill="var(--color-dim)">
          CS
        </text>
        <text x={W - 8} y={H - 2} fontSize="11" textAnchor="end" fill="var(--color-dim)">
          min {maxMin}
        </text>
      </svg>
      <figcaption className="flex gap-4 text-xs text-dim">
        <span className="text-accent">━ Tu CS</span>
        <span>┅ Referencia{a.metrics.refLabel ? ` (${a.metrics.refLabel})` : ''}</span>
      </figcaption>
    </figure>
  );
}

function Items({ ids, maps, label }: { ids: readonly number[]; maps: DdragonMaps; label: string }) {
  return (
    <div className="flex flex-col gap-1.5">
      <div className="text-sm text-dim">{label}</div>
      <div className="flex flex-wrap gap-2">
        {ids.length === 0 && <span className="text-sm text-dim">—</span>}
        {ids.map((id) => {
          const it = maps.items.get(id);
          return it ? (
            <GameImage
              key={id}
              src={it.icon}
              alt={it.name}
              title={it.name}
              className="size-10 rounded border border-line"
            />
          ) : (
            <span
              key={id}
              className="size-10 rounded border border-dashed border-line"
              title="Ítem desconocido"
            />
          );
        })}
      </div>
    </div>
  );
}

function Analysis({ a, maps }: { a: PostGameAnalysis; maps: DdragonMaps }) {
  const m = a.metrics;
  const name = (id: number) => maps.items.get(id)?.name ?? 'un ítem';
  return (
    <div className="flex flex-col gap-4" data-testid="postgame">
      <header className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
        <h2 className="text-3xl font-bold tracking-tight sm:text-4xl">
          {a.win === null ? 'Terminó la partida' : a.win ? 'Victoria' : 'Derrota'} ·{' '}
          {a.championName}
        </h2>
        <span className="num text-lg text-dim" data-testid="pg-kda">
          {a.kda.kills}/{a.kda.deaths}/{a.kda.assists} · {mmss(a.durationSec)}
        </span>
      </header>

      <Card title="3 puntos para la próxima" testId="pg-points">
        {a.points.length === 0 ? (
          <p className="text-base text-dim">Nada para marcar: partida pareja con lo esperado.</p>
        ) : (
          <Points items={a.points} />
        )}
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Qué hiciste bien" testId="pg-good">
          {a.good.length === 0 ? (
            <p className="text-sm text-dim">Esta vez no hay nada medible para destacar.</p>
          ) : (
            <ul className="flex flex-col gap-2 text-sm">
              {a.good.map((f, i) => (
                <li key={i} className="flex gap-2">
                  <span className="text-ok" aria-hidden="true">
                    ✓
                  </span>
                  {f.text}
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card title="Qué mejorar" testId="pg-bad">
          {a.bad.length === 0 ? (
            <p className="text-sm text-dim">Sin errores medibles. ¡Así se juega!</p>
          ) : (
            <ul className="flex flex-col gap-2 text-sm">
              {a.bad.map((f, i) => (
                <li key={i} className="flex gap-2">
                  <span className="text-bad" aria-hidden="true">
                    ✕
                  </span>
                  {f.text}
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Farmeo" testId="pg-cs">
          <dl className="num mb-3 grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
            <div>
              <dt className="text-dim">CS a los 10</dt>
              <dd className="text-lg font-semibold">{m.cs10 ?? '—'}</dd>
              {m.cs10Ref !== null && <dd className="text-dim">esperado ~{m.cs10Ref}</dd>}
            </div>
            <div>
              <dt className="text-dim">CS/min final</dt>
              <dd className="text-lg font-semibold">{m.csPerMin ?? '—'}</dd>
              {m.csPerMinRef !== null && <dd className="text-dim">ref. {m.csPerMinRef}</dd>}
            </div>
            <div>
              <dt className="text-dim">Muertes antes del 15</dt>
              <dd className="text-lg font-semibold">{m.deathsBefore15}</dd>
            </div>
            <div>
              <dt className="text-dim">Con +1,500 de oro</dt>
              <dd className="text-lg font-semibold">{m.deathsWithGold}</dd>
            </div>
          </dl>
          <CsChart a={a} />
        </Card>
        <Card title="Tu build contra la recomendada" testId="pg-build">
          <div className="flex flex-col gap-3">
            <Items ids={a.built} maps={maps} label="Compraste (ítems completos)" />
            <Items ids={a.recommended} maps={maps} label="La app te recomendó" />
            {m.adherence !== null && (
              <p className="num text-sm text-dim">
                Coincidencia: {Math.round(m.adherence * 100)} % de tus ítems completos eran los
                recomendados.
              </p>
            )}
          </div>
        </Card>
      </div>

      <Card title="Por qué (modo aprendizaje)" testId="pg-learning">
        {a.learning.length === 0 ? (
          <p className="text-sm text-dim">No se registraron compras completas en esta partida.</p>
        ) : (
          <ul className="flex flex-col gap-2.5 text-sm">
            {a.learning.map((l, i) => (
              <li key={i} className="flex gap-3">
                <span className={`num w-12 shrink-0 text-dim ${l.bought ? '' : 'italic'}`}>
                  min {l.minute}
                </span>
                <span>
                  <span className="font-semibold">{name(l.itemId)}</span>
                  {!l.bought && <span className="ml-2 text-accent">(no lo compraste)</span>}
                  <span className="block text-dim">{l.text.replace(/^Min \d+ · [^:]+: /, '')}</span>
                </span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}

function History({
  games,
  onOpen,
  current,
}: {
  games: readonly PostGameListItem[];
  onOpen: (id: number) => void;
  current: number | null;
}) {
  if (games.length === 0)
    return (
      <p className="text-base text-dim" data-testid="pg-history-empty">
        Todavía no hay partidas analizadas. Jugá una con la app abierta y acá queda el análisis.
      </p>
    );
  return (
    <ul className="flex flex-col gap-2" data-testid="pg-history">
      {games.map((g) => (
        <li key={g.id}>
          <button
            type="button"
            onClick={() => onOpen(g.id)}
            aria-pressed={current === g.id}
            className={`flex w-full items-center gap-4 rounded-xl border px-4 py-2.5 text-left hover:border-accent ${
              current === g.id ? 'border-accent/60 bg-accent/10' : 'border-line bg-panel'
            }`}
          >
            <span
              className={`w-20 font-semibold ${g.win === null ? 'text-dim' : g.win ? 'text-ok' : 'text-bad'}`}
            >
              {g.win === null ? 'Partida' : g.win ? 'Victoria' : 'Derrota'}
            </span>
            <span className="min-w-0 flex-1 truncate">{g.championName}</span>
            <span className="num text-sm text-dim">{mmss(g.durationSec)}</span>
            <span className="num hidden text-sm text-dim sm:inline">
              {new Date(g.endedAt).toLocaleDateString('es-MX', { day: 'numeric', month: 'short' })}
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}

/** Pantalla de fin de partida: análisis en 3 puntos, qué hiciste bien y qué mejorar, modo aprendizaje, progreso y el historial «Mis partidas». */
export function PostGameScreen({
  maps,
  riotId = null,
  gameMode = null,
  onClose,
  closeLabel = 'Cerrar',
  newChampSelect = false,
  practice = null,
}: {
  /** Cierra el resumen (se queda hasta que el usuario lo cierre). */
  onClose?: (() => void) | undefined;
  closeLabel?: string;
  /** Empezó otro champ select mientras se miraba el resumen: se avisa y se ofrece ir. */
  newChampSelect?: boolean;
  /** Herramienta de práctica: resumen simple (duración y build), sin análisis de rivales. */
  practice?: { champion: string; durationSec: number; items: number[] } | null;
  maps: DdragonMaps;
  riotId?: string | null;
  /** Modo de la última partida (para el HUD personalizado por modo). */
  gameMode?: string | null;
}) {
  const { latest, history, loading, open } = usePostGame(true);
  const hud = useHud('end', gameMode);
  const [tab, setTab] = useState<'esta' | 'mis'>('esta');
  const [picked, setPicked] = useState<{ id: number; a: PostGameAnalysis } | null>(null);
  const shown = picked?.a ?? latest;
  const progress = history?.progress ?? [];

  return (
    <div className="flex flex-1 flex-col gap-4 p-3 sm:p-6" data-testid="postgame-screen">
      {newChampSelect && (
        <div
          className="flex flex-wrap items-center gap-3 rounded-xl border border-accent/50 bg-accent/10 px-4 py-2.5"
          role="status"
          data-testid="pg-new-champselect"
        >
          <span className="font-semibold">Empezó un nuevo champ select.</span>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg bg-accent px-3 py-1 text-sm font-semibold text-bg"
            data-testid="pg-go-champselect"
          >
            Ir al champ select
          </button>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2" role="tablist" aria-label="Fin de partida">
        {(
          [
            ['esta', 'Esta partida'],
            ['mis', `Mis partidas${history ? ` (${history.games.length})` : ''}`],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={tab === id}
            onClick={() => setTab(id)}
            className={`rounded-full border px-4 py-1.5 text-sm font-semibold ${
              tab === id
                ? 'border-accent/60 bg-accent/10 text-accent'
                : 'border-line text-dim hover:text-ink'
            }`}
          >
            {label}
          </button>
        ))}
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            className="ml-auto rounded-full border border-line px-4 py-1.5 text-sm font-semibold hover:border-accent hover:text-accent"
            data-testid="pg-close"
          >
            {closeLabel}
          </button>
        )}
      </div>

      {tab === 'esta' && practice ? (
        <Card title="Herramienta de práctica" testId="pg-practice">
          <p className="text-lg">
            {practice.champion} · <span className="num">{mmss(practice.durationSec)}</span> de
            práctica
          </p>
          <div className="mt-3 flex flex-wrap gap-1.5" data-testid="pg-practice-build">
            {practice.items.length === 0 ? (
              <span className="text-dim">No armaste ítems.</span>
            ) : (
              practice.items.map((id, i) => {
                const it = maps.items.get(id);
                return (
                  <GameImage
                    key={`${id}-${i}`}
                    src={it?.icon}
                    alt={it?.name ?? 'Ítem'}
                    className="size-10 rounded border border-line"
                  />
                );
              })
            )}
          </div>
          <p className="mt-3 text-sm text-dim">
            En la práctica no hay rivales reales: no se hace análisis.
          </p>
        </Card>
      ) : tab === 'esta' ? (
        shown ? (
          <>
            {hud.has('end-errors') && <Analysis a={shown} maps={maps} />}
            {hud.has('end-share') && <ShareCard analysis={shown} maps={maps} riotId={riotId} />}
            {hud.has('end-progress') && progress.length > 0 && (
              <Card title="Tu progreso" testId="pg-progress">
                <ul className="flex flex-col gap-2 text-sm">
                  {progress.map((p) => (
                    <li key={p.type} className="num">
                      {p.text}
                    </li>
                  ))}
                </ul>
                {history?.focus && (
                  <p className="mt-3 text-base text-accent" data-testid="pg-focus">
                    Foco: {history.focus.text}
                  </p>
                )}
              </Card>
            )}
          </>
        ) : loading ? (
          <div className="flex flex-col gap-3" aria-busy="true" data-testid="pg-loading">
            <div className="skeleton h-10 w-2/3" />
            <div className="skeleton h-32 w-full" />
            <div className="skeleton h-32 w-full" />
          </div>
        ) : (
          <div className="flex flex-col items-start gap-2 p-2" data-testid="pg-empty">
            <h2 className="text-3xl font-bold tracking-tight">Terminó la partida</h2>
            <p className="max-w-2xl text-lg text-dim">
              No tengo datos suficientes para analizarla (hace falta tener la app abierta durante la
              partida). Volvé al lobby para la próxima.
            </p>
          </div>
        )
      ) : (
        <>
          <History
            games={history?.games ?? []}
            current={picked?.id ?? null}
            onOpen={async (id) => {
              const a = await open(id);
              if (a) {
                setPicked({ id, a });
                setTab('esta');
              }
            }}
          />
        </>
      )}
      <p className="text-xs text-dim">
        Número de partidas analizadas: {num(history?.games.length ?? 0)}. Todo sale de lo que viste
        en la partida (Live API) y de los motivos que registró la app.
      </p>
    </div>
  );
}
