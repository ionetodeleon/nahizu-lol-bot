'use client';

import { useState } from 'react';
import { JUNGLE_CAMPS, toMap, type MapSide, type RouteStat } from '@lolcoach/shared';
import { num } from '@/lib/format';
import { useJungleRoutes } from '@/lib/useJungle';
import { count } from '@lolcoach/shared';

const SIZE = 220;
const px = (x: number, y: number) => {
  const m = toMap(x, y);
  return { x: m.x * SIZE, y: m.y * SIZE };
};

/** Minimapa esquemático con la ruta numerada (los campamentos son aproximados; no es el mapa real). */
function Minimap({ side, route }: { side: MapSide; route: readonly string[] }) {
  const camps = JUNGLE_CAMPS.camps[side];
  const pts = route
    .map((id) => camps.find((c) => c.id === id))
    .filter((c): c is NonNullable<typeof c> => !!c);
  return (
    <svg
      viewBox={`0 0 ${SIZE} ${SIZE}`}
      className="size-44 shrink-0 rounded-xl border border-line bg-bg"
      role="img"
      aria-label={`Minimapa con la ruta: ${pts.map((c) => c.label).join(', ')}`}
    >
      {/* La diagonal del río y las líneas, solo como referencia visual. */}
      <line x1={0} y1={SIZE} x2={SIZE} y2={0} stroke="var(--color-line)" strokeWidth={10} />
      <rect x={1} y={1} width={SIZE - 2} height={SIZE - 2} fill="none" stroke="var(--color-line)" />
      {camps.map((c) => {
        const p = px(c.x, c.y);
        return <circle key={c.id} cx={p.x} cy={p.y} r={4} fill="var(--color-dim)" opacity={0.5} />;
      })}
      <polyline
        points={pts.map((c) => `${px(c.x, c.y).x},${px(c.x, c.y).y}`).join(' ')}
        fill="none"
        stroke="var(--color-accent)"
        strokeWidth={2.5}
        strokeLinejoin="round"
        strokeDasharray="5 3"
      />
      {pts.map((c, i) => {
        const p = px(c.x, c.y);
        return (
          <g key={`${c.id}-${i}`}>
            <circle cx={p.x} cy={p.y} r={10} fill="var(--color-accent)" />
            <text
              x={p.x}
              y={p.y + 4}
              textAnchor="middle"
              fontSize={12}
              fontWeight={800}
              fill="var(--color-bg)"
            >
              {i + 1}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

const label = (id: string) => JUNGLE_CAMPS.camps.blue.find((c) => c.id === id)?.label ?? id;

/**
 * Ruta de apertura sugerida para el jungla (de los timelines de la meta): minimapa con la ruta numerada, el minuto típico del primer gank o
 * cangrejo y la muestra de cada ruta (n y winrate). Sin muestra suficiente no se muestra nada.
 */
export function JungleRouteCard({
  championId,
  side,
  active,
  compact = false,
}: {
  championId: number | null;
  side: MapSide | null;
  active: boolean;
  compact?: boolean;
}) {
  const data = useJungleRoutes(championId, side, active);
  const [i, setI] = useState(0);
  if (!active || !data || data.routes.length === 0) return null;
  const sel: RouteStat = data.routes[Math.min(i, data.routes.length - 1)]!;
  return (
    <section
      className="rounded-2xl border border-line bg-panel/80 p-4"
      aria-label="Ruta de jungla sugerida"
      data-testid="jungle-route"
    >
      <h3 className="mb-3 text-sm font-semibold uppercase tracking-[0.14em] text-dim">
        Ruta de apertura · lado {sel.side === 'blue' ? 'azul' : 'rojo'}
      </h3>
      <div className={`flex gap-4 ${compact ? 'flex-wrap' : ''}`}>
        <Minimap side={sel.side} route={sel.route} />
        <div className="flex min-w-0 flex-1 flex-col gap-2">
          <ol className="flex flex-wrap items-center gap-1.5 text-sm" data-testid="jungle-steps">
            {sel.route.map((id, k) => (
              <li key={`${id}-${k}`} className="flex items-center gap-1.5">
                <span className="num grid size-5 place-items-center rounded-full bg-accent text-xs font-bold text-bg">
                  {k + 1}
                </span>
                {label(id)}
              </li>
            ))}
          </ol>
          <p className="num text-sm text-dim" data-testid="jungle-stats">
            {Math.round(sel.winrate * 100)} % de victorias · n={num(sel.games)}
            {sel.firstMin !== null && ` · primer gank o cangrejo ≈ min ${sel.firstMin}`}
          </p>
          {data.routes.length > 1 && (
            <div className="flex flex-wrap gap-1.5" role="group" aria-label="Elegir otra ruta">
              {data.routes.map((r, k) => (
                <button
                  key={`${r.side}${r.route.join('')}`}
                  type="button"
                  aria-pressed={k === i}
                  onClick={() => setI(k)}
                  className={`rounded-full border px-3 py-1 text-xs ${k === i ? 'border-accent/60 bg-accent/10 text-accent' : 'border-line text-dim hover:text-ink'}`}
                >
                  Ruta {k + 1} · {Math.round(r.winrate * 100)} % (n={r.games})
                </button>
              ))}
            </div>
          )}
          <p className="text-xs text-dim">
            Posiciones de los campamentos aproximadas. Sacado de{' '}
            {count(data.games, 'partida', 'partidas', num(data.games))} del parche {data.patch}.
          </p>
        </div>
      </div>
    </section>
  );
}
