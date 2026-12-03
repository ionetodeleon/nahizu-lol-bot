'use client';

import { useMemo, useState } from 'react';
import {
  RARITY_NAME,
  SHOW_AUGMENT_WINRATES,
  augmentProfileForMode,
  rankOffered,
  searchAugments,
  type AugmentRow,
  type AugmentTier,
  type LiveSnapshot,
} from '@lolcoach/shared';
import { itemName } from '@/lib/format';
import { useAugments } from '@/lib/useAugments';
import type { DdragonMaps } from '@/lib/useDdragon';

const TIER_STYLE: Record<AugmentTier, string> = {
  S: 'bg-accent text-bg',
  A: 'bg-ok/80 text-bg',
  B: 'bg-line text-ink',
  C: 'bg-bad/70 text-bg',
};
const RARITY_DOT = { silver: 'bg-dim', gold: 'bg-accent', prismatic: 'bg-fuchsia-400' } as const;
import { GameImage } from '@/components/ui/GameImage';
import { count } from '@lolcoach/shared';

const pct = (x: number) => `${(x * 100).toFixed(1).replace('.', ',')} %`;

function Row({ r, highlight }: { r: AugmentRow; highlight?: boolean }) {
  return (
    <li
      className={`flex items-center gap-3 rounded-lg px-2 py-1.5 ${highlight ? 'border border-accent bg-accent/10' : ''}`}
      data-testid="augment-row"
      data-recommended={SHOW_AUGMENT_WINRATES && r.recommended ? '1' : '0'}
    >
      {SHOW_AUGMENT_WINRATES && (
        <span
          className={`grid size-6 shrink-0 place-items-center rounded text-xs font-extrabold ${TIER_STYLE[r.tier]}`}
          aria-label={`Tier ${r.tier}`}
        >
          {r.tier}
        </span>
      )}
      <GameImage src={r.icon} alt={r.name} className="size-8 shrink-0 rounded-md" />
      <span
        className={`size-2.5 shrink-0 rounded-full ${RARITY_DOT[r.rarity]}`}
        title={RARITY_NAME[r.rarity]}
        aria-hidden
      />
      <span className="min-w-0 flex-1 truncate font-medium" title={r.description || r.name}>
        {r.name}
        {SHOW_AUGMENT_WINRATES && r.recommended && (
          <span className="ml-2 rounded-full bg-accent px-2 py-0.5 text-xs font-bold text-bg">
            Recomendado
          </span>
        )}
      </span>
      <span className="shrink-0 tabular-nums text-sm text-dim">
        {SHOW_AUGMENT_WINRATES ? `${pct(r.winrate)}${r.preliminary ? '*' : ''} · ` : ''}n={r.games}
        {' · '}uso {pct(r.pickrate)}
      </span>
    </li>
  );
}

/**
 * Aumentos de Arena y ARAM Caos. Si la Live API informa los aumentos ofrecidos, ordena las opciones de la ronda con su winrate y n y marca UNA recomendada;
 * si no, muestra la tier list S/A/B/C del campeón (o del modo si no hay muestra) con buscador y marca los que ya elegiste. Nunca elige por el usuario.
 */
export function AugmentsCard({
  gameMode,
  championId,
  maps,
  snapshot,
  compact,
}: {
  gameMode: string;
  championId: number | null;
  maps: DdragonMaps;
  snapshot?: LiveSnapshot | null;
  /** En el champ select: solo ítems y dúo de Arena (los aumentos se eligen en partida). */
  compact?: boolean;
}) {
  const profile = augmentProfileForMode(gameMode);
  const data = useAugments(gameMode, championId, !!profile);
  const [query, setQuery] = useState('');
  const live = snapshot?.augments;
  const offered = useMemo(
    () => (data && live?.offered.length ? rankOffered(live.offered, data.rows) : null),
    [data, live?.offered],
  );
  const chosen = useMemo(() => {
    const set = new Set(live?.chosen ?? []);
    return data?.rows.filter((r) => set.has(r.id)) ?? [];
  }, [data, live?.chosen]);
  if (!profile || (compact && profile === 'mayhem')) return null;
  const title = profile === 'arena' ? 'Aumentos de Arena' : 'Aumentos de ARAM Caos';
  const shown = data ? searchAugments(data.rows, query) : [];

  return (
    <section
      className="flex flex-col gap-3 rounded-xl border border-line bg-panel p-4"
      aria-label={title}
      data-testid="augments-card"
      data-source={data?.source ?? 'loading'}
    >
      <header className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="text-lg font-bold">{title}</h3>
        {data && data.source !== 'none' && (
          <span className="text-xs text-dim">
            {data.source === 'champion' ? 'Tu campeón' : 'General del modo'} ·{' '}
            {count(data.games, 'partida', 'partidas')}· parche {data.patch}
            {SHOW_AUGMENT_WINRATES && profile === 'arena' ? ' · WR = top 4' : ''}
          </span>
        )}
      </header>
      {!data && <p className="text-sm text-dim">Cargando aumentos…</p>}
      {data?.source === 'none' && (
        <p className="text-sm text-dim" data-testid="augments-empty">
          Todavía no hay datos de aumentos de este modo. Aparecen cuando la meta junta partidas
          (Configuración → Buscar ahora).
        </p>
      )}
      {data?.notice && (
        <p className="text-sm text-accent" data-testid="augments-notice">
          {data.notice}
        </p>
      )}

      {data && data.source !== 'none' && !compact && (
        <>
          {offered && (
            <div data-testid="augments-offered">
              <h4 className="mb-1 text-sm font-semibold text-dim">Opciones de esta ronda</h4>
              <ul className="flex flex-col gap-1">
                {offered.options.map((r) => (
                  <Row key={r.id} r={r} highlight={SHOW_AUGMENT_WINRATES && r.recommended} />
                ))}
              </ul>
              {offered.unknown.length > 0 && (
                <p className="mt-1 text-xs text-dim">
                  {offered.unknown.length} opción(es) sin datos de este campeón.
                </p>
              )}
              {SHOW_AUGMENT_WINRATES &&
                offered.options.length > 0 &&
                !offered.options.some((r) => r.recommended) && (
                  <p className="mt-1 text-xs text-dim" data-testid="augments-no-pick">
                    Ninguna se destaca con la muestra actual: elegí la que te cierre.
                  </p>
                )}
            </div>
          )}
          {chosen.length > 0 && (
            <p className="text-sm" data-testid="augments-chosen">
              <span className="text-dim">Ya elegiste: </span>
              {chosen.map((r) => r.name).join(' · ')}
            </p>
          )}
          {!offered && (
            <p className="text-xs text-dim">
              La Live API no informa los aumentos que te ofrecen: buscá los que te tocaron en la
              lista.
            </p>
          )}
          <label className="flex flex-col gap-1 text-sm">
            <span className="text-dim">Buscar aumento</span>
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Escribí parte del nombre…"
              className="rounded-lg border border-line bg-bg px-3 py-2"
              data-testid="augments-search"
            />
          </label>
          <ul
            className="flex max-h-52 flex-col gap-0.5 overflow-y-auto"
            data-testid="augments-list"
          >
            {shown.slice(0, 40).map((r) => (
              <Row key={r.id} r={r} />
            ))}
            {shown.length === 0 && (
              <li className="px-2 py-1.5 text-sm text-dim">Ningún aumento coincide.</li>
            )}
          </ul>
          <p className="text-xs text-dim">
            {SHOW_AUGMENT_WINRATES
              ? 'Tier por winrate suavizado contra el promedio del campeón. * = muestra chica.'
              : 'Cuánto se elige cada uno entre las partidas de la meta. La decisión es tuya.'}
          </p>
        </>
      )}

      {profile === 'arena' && data && data.items.length > 0 && (
        <div data-testid="arena-items">
          <h4 className="mb-1 text-sm font-semibold text-dim">Ítems de Arena más usados</h4>
          <ul className="flex flex-wrap gap-2">
            {data.items.map((i) => (
              <li key={i.id} className="rounded-lg border border-line px-2 py-1 text-sm">
                {itemName(maps, i.id)}{' '}
                <span className="tabular-nums text-dim">
                  {SHOW_AUGMENT_WINRATES ? `${pct(i.winrate)} · ` : ''}uso{' '}
                  {pct(i.games / Math.max(1, data.games))} · n={i.games}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
      {profile === 'arena' && data && data.partners.length > 0 && (
        <div data-testid="arena-partners">
          <h4 className="mb-1 text-sm font-semibold text-dim">Mejores compañeros de dúo</h4>
          <ul className="flex flex-wrap gap-2">
            {data.partners.map((p) => (
              <li key={p.championId} className="rounded-lg border border-line px-2 py-1 text-sm">
                {maps.champions.get(p.championId)?.name ?? `Campeón ${p.championId}`}{' '}
                <span className="tabular-nums text-dim">
                  {SHOW_AUGMENT_WINRATES ? `${pct(p.winrate)} · ` : ''}uso{' '}
                  {pct(p.games / Math.max(1, data.games))} · n={p.games}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
