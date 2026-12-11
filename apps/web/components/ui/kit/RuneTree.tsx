import { STAT_SHARDS, type RuneTree as RuneTreeData } from '@lolcoach/shared';
import { GameIcon } from './GameIcon';

/**
 * Árbol de runas completo: rama principal (clave + 3 filas) y secundaria (3 filas) + fragmentos. Las elegidas resaltadas en dorado y el
 * resto apagado (como U.GG, pero con nuestros colores).
 */
export function RuneTree({
  primary,
  secondary,
  selected,
  shards = [],
}: {
  primary: RuneTreeData | undefined;
  secondary: RuneTreeData | undefined;
  /** Ids de las 6 runas elegidas. */
  selected: ReadonlyArray<number>;
  /** Ids de los 3 fragmentos (5001…5013). */
  shards?: ReadonlyArray<number>;
}) {
  const pick = new Set(selected);
  const Tree = ({
    tree,
    skipKeystone,
  }: {
    tree: RuneTreeData | undefined;
    skipKeystone?: boolean;
  }) => (
    <div className="flex flex-col gap-3.5" data-testid="rune-tree">
      <div className="flex items-center gap-2 rounded-lg bg-panel2 px-3 py-2 text-sm font-semibold text-ink">
        {tree && <GameIcon src={tree.icon} name={tree.name} size="xs" shape="round" />}
        {tree?.name ?? '—'}
      </div>
      {(tree?.slots ?? []).slice(skipKeystone ? 1 : 0).map((row, i) => (
        <div key={i} className="flex items-center gap-3.5">
          {row.map((r) => (
            <GameIcon
              key={r.id}
              src={r.icon}
              name={`${r.name}: ${r.shortDesc.replace(/<[^>]+>/g, '')}`}
              size={!skipKeystone && i === 0 ? 'lg' : 'md'}
              shape="round"
              state={pick.has(r.id) ? 'recommended' : 'off'}
            />
          ))}
        </div>
      ))}
    </div>
  );
  return (
    <div className="flex flex-wrap items-start gap-x-12 gap-y-5" data-testid="rune-page">
      <Tree tree={primary} />
      <div className="flex flex-col gap-4">
        <Tree tree={secondary} skipKeystone />
        {shards.length > 0 && (
          <div className="flex items-center gap-3.5 border-t border-line pt-3" data-testid="shards">
            {shards.map((id, i) => (
              <GameIcon
                key={`${id}-${i}`}
                src={STAT_SHARDS[id]?.icon}
                name={STAT_SHARDS[id]?.name ?? `Fragmento ${id}`}
                size="sm"
                shape="round"
                state="recommended"
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
