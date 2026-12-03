import type { ItemRecommendation, LiveSnapshot } from '@lolcoach/shared';
import { normalizeItemId } from '@lolcoach/shared';
import type { DdragonMaps } from '@/lib/useDdragon';
import { itemName } from '@/lib/format';
import { GameImage } from '@/components/ui/GameImage';

const SLOTS = 6;

/**
 * "Resto de la build": seis slots con el ícono real de cada ítem. Completados = llenos; pendientes = punteados
 * (el próximo ítem lleva el borde dorado).
 */
export function BuildPath({
  rec,
  snapshot,
  maps,
  compact = false,
}: {
  rec: ItemRecommendation;
  snapshot: LiveSnapshot;
  maps: DdragonMaps;
  compact?: boolean;
}) {
  const me = snapshot.players.find((p) => p.isActive);
  const owned = (me?.items ?? [])
    .map((i) => normalizeItemId(i.id))
    .filter((id) => {
      const k = maps.items.get(id)?.kind;
      return k === 'legendary' || k === 'boots';
    });
  const ownedSet = new Set(owned);
  const pending = [rec.nextItemId, ...rec.pathIds.filter((id) => id !== rec.nextItemId)].filter(
    (id, i, a) => !ownedSet.has(id) && a.indexOf(id) === i,
  );
  const slots = [
    ...owned.slice(0, SLOTS).map((id) => ({ id, done: true })),
    ...pending.map((id) => ({ id, done: false })),
  ].slice(0, SLOTS);
  while (slots.length < SLOTS) slots.push({ id: -1, done: false });

  return (
    <section
      aria-label="Resto de la build"
      className="flex flex-1 flex-col rounded-2xl border border-line bg-panel p-3 sm:p-4 lg:min-h-0"
    >
      <h3 className="mb-2 text-sm font-semibold uppercase tracking-[0.14em] text-dim">
        Resto de la build
      </h3>
      <ul
        className={`grid flex-1 content-start gap-x-3 gap-y-3 ${compact ? 'grid-cols-6' : 'grid-cols-3'}`}
        data-testid="build-slots"
      >
        {slots.map((s, i) => {
          const it = s.id > 0 ? maps.items.get(s.id) : undefined;
          const next = !s.done && s.id === rec.nextItemId;
          return (
            <li
              key={`${s.id}-${i}`}
              className="flex flex-col items-center gap-1.5"
              data-state={s.id < 0 ? 'empty' : s.done ? 'done' : 'pending'}
            >
              {s.id < 0 ? (
                <div
                  className="aspect-square w-full rounded-xl border-2 border-dashed border-line/60"
                  aria-hidden
                />
              ) : it ? (
                <GameImage
                  src={it.icon}
                  alt={it.name}
                  title={it.name}
                  className={`aspect-square w-full rounded-xl object-cover ${
                    s.done
                      ? 'border-2 border-line'
                      : next
                        ? 'border-2 border-dashed border-accent opacity-90'
                        : 'border-2 border-dashed border-dim/60 opacity-60'
                  }`}
                />
              ) : (
                <div
                  className="grid aspect-square w-full place-items-center rounded-xl border-2 border-dashed border-line text-dim"
                  title={itemName(maps, s.id)}
                >
                  ?
                </div>
              )}
              <span className="line-clamp-2 w-full text-center text-sm text-dim">
                {s.id > 0 ? itemName(maps, s.id) : '—'}
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
