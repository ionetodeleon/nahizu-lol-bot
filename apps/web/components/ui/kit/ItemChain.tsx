import type { ReactNode } from 'react';
import type { ItemLite } from '@lolcoach/shared';
import { GameIcon, type IconSize } from './GameIcon';

export interface ChainItem {
  id: number;
  state?: 'done' | 'next' | 'pending';
  /** Debajo del ícono (p. ej. «56 % · n=640»). */
  caption?: ReactNode;
  /** Indicador chico (⇄): la composición enemiga cambió este ítem. */
  changed?: string | undefined;
}

/** Cadena de ítems con flechas (core build): comprados llenos, el siguiente dorado, los pendientes punteados. */
export function ItemChain({
  items,
  itemMap,
  size = 'lg',
  arrows = true,
  testId,
}: {
  items: ReadonlyArray<ChainItem>;
  itemMap: ReadonlyMap<number, ItemLite>;
  size?: IconSize;
  arrows?: boolean;
  testId?: string;
}) {
  return (
    <ol className="flex flex-wrap items-start gap-x-1.5 gap-y-2" data-testid={testId}>
      {items.map((it, i) => {
        const info = itemMap.get(it.id);
        const name = info?.name ?? `ítem desconocido (${it.id})`;
        return (
          <li
            key={`${it.id}-${i}`}
            className="flex items-start gap-1.5"
            data-state={it.state ?? 'done'}
          >
            <div className="relative flex flex-col items-center gap-1">
              <GameIcon src={info?.icon} name={name} size={size} state={it.state ?? 'done'} />
              {it.changed && (
                <span
                  className="absolute -right-1 -top-1 grid size-4 place-items-center rounded-full bg-accent text-[10px] font-bold leading-none text-bg"
                  title={it.changed}
                  aria-label={it.changed}
                  data-testid="chain-changed"
                >
                  ⇄
                </span>
              )}
              {it.caption && (
                <span className="num text-[11px] leading-none text-dim">{it.caption}</span>
              )}
            </div>
            {arrows && i < items.length - 1 && (
              <span className="mt-2.5 text-dim" aria-hidden>
                →
              </span>
            )}
          </li>
        );
      })}
    </ol>
  );
}
