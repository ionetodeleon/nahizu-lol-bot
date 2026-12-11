'use client';

import type { DdragonMaps } from '@/lib/useDdragon';
import { useChampionDetail } from '@/lib/useExplorer';
import { Panel } from '@/components/ui/kit/Panel';
import { ItemColumn } from '@/components/ui/kit/BuildParts';

/**
 * Opciones de 4.º, 5.º y 6.º ítem de la meta, en columnas como la ficha del campeón (ícono, win rate y partidas).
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
        <div className="grid gap-x-6 gap-y-4 sm:grid-cols-3">
          {slots.map((s) => (
            <div key={s.slot} data-testid={`late-slot-${s.slot}`}>
              <ItemColumn
                title={`${s.slot}.º ítem`}
                usageOnly={usageOnly}
                items={maps.items}
                options={s.options.map((o) => ({
                  itemId: Number(o.key),
                  winrate: o.winrate,
                  games: o.games,
                  reliable: o.reliable,
                  share: o.share,
                }))}
              />
            </div>
          ))}
        </div>
      )}
    </Panel>
  );
}
