import type { ItemLite } from '@lolcoach/shared';
import { count } from '@lolcoach/shared';
import { num, pct } from '@/lib/format';
import { GameIcon } from './GameIcon';
import { TEXT, wrTone } from './tone';

export interface SlotOption {
  itemId: number;
  winrate: number;
  games: number;
  /** Es el que recomendamos hoy (dorado). */
  chosen?: boolean;
}

/** «Cuarta · Quinta · Sexta opción»: una columna por ranura con 2–3 opciones cada una (win rate y partidas). */
export function SlotOptionsGrid({
  slots,
  itemMap,
}: {
  slots: ReadonlyArray<{ slot: 4 | 5 | 6; options: ReadonlyArray<SlotOption> }>;
  itemMap: ReadonlyMap<number, ItemLite>;
}) {
  const ORD = { 4: 'Cuarta opción', 5: 'Quinta opción', 6: 'Sexta opción' } as const;
  return (
    <div className="grid grid-cols-3 gap-3" data-testid="slot-options-grid">
      {slots.map((s) => (
        <div key={s.slot} className="flex min-w-0 flex-col gap-1.5">
          <h4 className="border-l-2 border-line pl-1.5 text-[11px] font-semibold uppercase tracking-wide text-dim">
            {ORD[s.slot]}
          </h4>
          {s.options.slice(0, 3).map((o) => {
            const info = itemMap.get(o.itemId);
            return (
              <div
                key={o.itemId}
                className="flex items-center gap-2"
                data-chosen={o.chosen || undefined}
              >
                <GameIcon
                  src={info?.icon}
                  name={info?.name ?? `ítem desconocido (${o.itemId})`}
                  size="md"
                  {...(o.chosen ? { state: 'recommended' as const } : {})}
                />
                <div className="num flex min-w-0 flex-col leading-tight">
                  <span className={`text-sm font-semibold ${TEXT[wrTone(o.winrate)]}`}>
                    {pct(o.winrate)}
                  </span>
                  <span className="text-[11px] text-dim">
                    {count(o.games, 'partida', 'partidas', num(o.games))}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      ))}
    </div>
  );
}
