'use client';

import { count } from '@lolcoach/shared';
import type { DdragonMaps } from '@/lib/useDdragon';
import { useChampionDetail } from '@/lib/useExplorer';
import { pct } from '@/lib/format';
import { Panel } from '@/components/ui/kit/Panel';
import { GameIcon } from '@/components/ui/kit/GameIcon';

/**
 * Opciones de 4.º, 5.º y 6.º ítem de la meta (win rate y n por ranura).
 * `usageOnly` (Arena/aumentos): solo el % de uso, sin win rate, por la política de Riot.
 */
export function LateItems({
  championId,
  role,
  profile,
  maps,
  usageOnly = false,
}: {
  championId: number;
  role: string;
  profile: string;
  maps: DdragonMaps;
  usageOnly?: boolean;
}) {
  const d = useChampionDetail({ championId, role: role.toUpperCase() }, profile);
  if (d === undefined)
    return (
      <Panel title="Ítems 4.º a 6.º">
        <div className="skeleton h-16" aria-busy="true" />
      </Panel>
    );
  const slots = (d?.slots ?? []).filter((s) => s.options.length > 0);
  return (
    <Panel title="Ítems 4.º a 6.º" testId="late-items">
      {slots.length === 0 ? (
        <p className="text-sm text-dim" data-testid="late-items-empty">
          Todavía no hay muestra de ítems tardíos para este campeón y rol.
        </p>
      ) : (
        <div className="flex flex-col gap-3">
          {slots.map((s) => (
            <div key={s.slot} data-testid={`late-slot-${s.slot}`}>
              <div className="mb-1 text-xs font-semibold text-dim">Ranura {s.slot}</div>
              <ul className="flex flex-wrap gap-3">
                {s.options.slice(0, 4).map((o) => {
                  const id = Number(o.key);
                  const it = maps.items.get(id);
                  return (
                    <li key={o.key} className="flex items-center gap-2">
                      <GameIcon src={it?.icon} name={it?.name ?? `Ítem ${id}`} size="md" />
                      <span className="num text-xs text-dim">
                        {usageOnly ? (
                          <>{pct(o.share)} de uso</>
                        ) : (
                          <>
                            <span className="text-text">{pct(o.winrate)}</span> ·{' '}
                            {count(o.games, 'partida', 'partidas')}
                            {o.reliable ? '' : ' (muestra chica)'}
                          </>
                        )}
                      </span>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </div>
      )}
    </Panel>
  );
}
