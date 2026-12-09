'use client';

import { useState } from 'react';
import type { ItemRecommendation, LiveSnapshot } from '@lolcoach/shared';
import { normalizeItemId } from '@lolcoach/shared';
import type { DdragonMaps } from '@/lib/useDdragon';
import { itemName, num } from '@/lib/format';
import { GameImage } from '@/components/ui/GameImage';
import { RecalcButton } from '@/components/ui/RecalcButton';
import { coreSourceText, stageLabel } from './NextItemHero';
import { firstSentence, itemStatsText } from './itemStats';

const SLOTS = 6;

interface Slot {
  id: number;
  state: 'done' | 'next' | 'pending' | 'empty';
  /** Indicador chico: la composición enemiga cambió este ítem (o conviene cambiarlo). */
  changed?: string | undefined;
}

/**
 * Build completa en una fila: los seis ítems en orden y las botas. Comprados llenos, el siguiente resaltado y los pendientes punteados.
 * Al pasar el mouse (o enfocar) por un ítem, una línea dice su nombre y por qué; con un indicador chico si la composición lo cambió.
 */
export function BuildRow({
  rec,
  snapshot,
  maps,
  compact = false,
  onRecalculate,
}: {
  rec: ItemRecommendation;
  snapshot: LiveSnapshot;
  maps: DdragonMaps;
  compact?: boolean;
  /** Solo si hay IA configurada. */
  onRecalculate?: (() => void) | undefined;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const me = snapshot.players.find((p) => p.isActive);
  const kindOf = (id: number) => maps.items.get(id)?.kind;
  const mine = (me?.items ?? []).map((i) => normalizeItemId(i.id));
  const ownedLegendary = mine.filter((id) => kindOf(id) === 'legendary');
  const ownedBoots = mine.find((id) => kindOf(id) === 'boots');
  const owned = new Set(mine);

  // Ítems que pone la meta por ranura (para marcar los que la composición enemiga cambió).
  const metaTop = rec.slotOptions?.length
    ? [...rec.slotOptions].sort((a, b) => b.games - a.games)[0]!.itemId
    : null;
  const nextIsBoots = kindOf(rec.nextItemId) === 'boots';
  const pending: number[] = [];
  const push = (id: number) => {
    if (id > 0 && !owned.has(id) && kindOf(id) !== 'boots' && !pending.includes(id))
      pending.push(id);
  };
  if (!rec.complete && !nextIsBoots) push(rec.nextItemId);
  for (const id of rec.pathIds) push(id);

  const swapSell = rec.complete ? rec.swap?.sellId : undefined;
  const slots: Slot[] = [
    ...ownedLegendary.slice(0, SLOTS).map((id): Slot => ({
      id,
      state: 'done',
      changed:
        swapSell === id && rec.swap
          ? `Conviene cambiarlo por ${itemName(maps, rec.swap.buyId)}: ${rec.swap.reason}`
          : undefined,
    })),
    ...pending.map((id): Slot => ({
      id,
      state: !rec.complete && id === rec.nextItemId ? 'next' : 'pending',
      changed:
        id === rec.nextItemId && metaTop !== null && metaTop !== id && rec.stage === 'situational'
          ? `La composición enemiga lo cambió (la meta pone ${itemName(maps, metaTop)})`
          : undefined,
    })),
  ].slice(0, SLOTS);
  while (slots.length < SLOTS) slots.push({ id: -1, state: 'empty' });

  const bootsId = ownedBoots ?? (nextIsBoots ? rec.nextItemId : (rec.boots?.itemId ?? -1));
  const boots: Slot =
    bootsId > 0
      ? {
          id: bootsId,
          state: ownedBoots ? 'done' : nextIsBoots ? 'next' : 'pending',
        }
      : { id: -1, state: 'empty' };

  // La línea tiene que entrar entera (sin «…» del CSS): si no cabe, se suelta primero la frase del motivo y, si aún no entra, se corta con «…» explícito.
  const maxChars = compact ? 62 : 88;
  const fit = (text: string) =>
    text.length <= maxChars ? text : `${text.slice(0, maxChars - 1).trimEnd()}…`;
  const whyFull = (s: Slot): string => {
    if (s.id < 0) return '';
    const base =
      s.state === 'done'
        ? 'comprado'
        : s.state === 'next'
          ? firstSentence(rec.reason)
          : 'en el camino de la build';
    return `${itemName(maps, s.id)} — ${[base, itemStatsText(rec, s.id), s.changed].filter(Boolean).join(' · ')}`;
  };
  const why = (s: Slot): string => {
    if (s.id < 0) return '';
    const full = whyFull(s);
    if (full.length <= maxChars) return full;
    const short = `${itemName(maps, s.id)} — ${[s.state === 'done' ? 'comprado' : null, itemStatsText(rec, s.id), s.changed].filter(Boolean).join(' · ')}`;
    return fit(short.endsWith('— ') ? full : short);
  };

  const size = compact ? 'size-9' : 'size-11';
  const cell = (s: Slot, key: string) => {
    const it = s.id > 0 ? maps.items.get(s.id) : undefined;
    const border =
      s.state === 'done'
        ? 'border-2 border-line'
        : s.state === 'next'
          ? 'border-2 border-accent ring-2 ring-accent/40'
          : 'border-2 border-dashed border-dim/60 opacity-70';
    return (
      <li
        key={key}
        className="relative"
        data-testid="build-slot"
        data-state={s.state}
        data-item-id={s.id > 0 ? s.id : undefined}
        title={whyFull(s) || undefined}
      >
        {s.id < 0 ? (
          <div className={`${size} rounded-lg border-2 border-dashed border-line/50`} aria-hidden />
        ) : (
          <button
            type="button"
            className="block rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-accent"
            aria-label={whyFull(s)}
            onMouseEnter={() => setHover(s.id)}
            onMouseLeave={() => setHover(null)}
            onFocus={() => setHover(s.id)}
            onBlur={() => setHover(null)}
          >
            {it ? (
              <GameImage
                src={it.icon}
                alt={it.name}
                className={`${size} rounded-lg object-cover ${border}`}
              />
            ) : (
              <div className={`grid ${size} place-items-center rounded-lg ${border} text-dim`}>
                ?
              </div>
            )}
          </button>
        )}
        {s.changed && (
          <span
            className="absolute -right-1 -top-1 grid size-4 place-items-center rounded-full bg-accent text-[10px] font-bold leading-none text-black"
            data-testid="build-changed"
            aria-label="Cambiado por la composición enemiga"
          >
            ⇄
          </span>
        )}
      </li>
    );
  };

  const all = [...slots, boots];
  const hovered = hover !== null ? all.find((s) => s.id === hover) : undefined;
  const nextSlot = all.find((s) => s.state === 'next');
  const swap = rec.complete ? rec.swap : null;
  const source = coreSourceText(rec);

  return (
    <section
      aria-label="Build completa"
      className="flex shrink-0 items-center gap-x-4 gap-y-1 rounded-xl border border-line bg-panel px-3 py-2 max-sm:flex-wrap"
      data-testid="build-row"
    >
      <ul className="flex items-center gap-1.5" data-testid="build-slots">
        {slots.map((s, i) => cell(s, `${s.id}-${i}`))}
        <li className="mx-0.5 h-7 w-px bg-line" aria-hidden />
        {cell(boots, 'boots')}
      </ul>
      <div className="flex min-w-0 flex-1 flex-col leading-tight max-sm:basis-full">
        <div
          className="text-xs font-semibold uppercase tracking-[0.12em] text-accent sm:truncate"
          data-testid="stage-label"
        >
          {rec.complete ? (
            <span data-testid="build-complete">Tu build está completa</span>
          ) : (
            <>
              {stageLabel(rec)}
              {nextSlot && (
                <span className="ml-2 normal-case tracking-normal text-ink">
                  Siguiente: <b data-testid="next-item-name">{itemName(maps, nextSlot.id)}</b>
                </span>
              )}
            </>
          )}
          {source && (
            <span
              className="ml-2 hidden font-normal normal-case tracking-normal text-dim min-[1500px]:inline"
              data-testid="core-source"
              title={source}
            >
              {source}
            </span>
          )}
        </div>
        <p className="text-sm text-dim sm:truncate" data-testid="build-why" aria-live="off">
          {hovered ? (
            why(hovered)
          ) : swap ? (
            <>
              <span className="text-ink" data-testid="swap-title">
                Vendé {itemName(maps, swap.sellId)} → comprá {itemName(maps, swap.buyId)}
              </span>{' '}
              · <span data-testid="swap-reason">{swap.reason}</span> ·{' '}
              <span data-testid="swap-gold">
                {swap.goldMissing > 0 ? `te faltan ${num(swap.goldMissing)}` : 'ya te alcanza'}
              </span>
            </>
          ) : rec.complete ? (
            <span data-testid="swap-none">
              <b className="text-ink" data-testid="build-complete-ok">
                Build completa ✓
              </b>{' '}
              · sin un cambio que valga la pena contra el equipo rival
              {rec.spare && rec.spare.itemIds.length > 0 && (
                <span data-testid="spare">
                  {' '}
                  · te sobran {num(Math.round(rec.spare.gold))} de oro:{' '}
                  {rec.spare.itemIds.map((id) => itemName(maps, id)).join(' o ')}
                </span>
              )}
            </span>
          ) : nextSlot ? (
            why(nextSlot)
          ) : (
            ''
          )}
        </p>
      </div>
      {rec.skill && (
        <p
          className="flex shrink-0 items-center gap-2 rounded-lg border border-accent/60 bg-accent/10 px-2 py-1 text-sm font-semibold"
          data-testid="skill-hint"
          role="status"
          title={rec.skill.reason}
        >
          <span
            className="grid size-6 place-items-center rounded-md bg-accent text-base font-black text-bg"
            aria-hidden="true"
          >
            {rec.skill.skill}
          </span>
          <span>
            Subí la {rec.skill.skill}
            {rec.skill.unspent > 1 && (
              <span className="ml-1 font-normal text-dim">({rec.skill.unspent})</span>
            )}
          </span>
        </p>
      )}
      <span className="hidden shrink-0 text-xs text-dim xl:inline" data-testid="source-badge">
        {rec.source === 'llm' ? 'Elegido por la IA' : 'Según el motor'}
      </span>
      {onRecalculate && <RecalcButton onClick={onRecalculate} watch={rec} />}
    </section>
  );
}
