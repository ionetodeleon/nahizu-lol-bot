'use client';

import { parseRunePageKey, PROFILE_NAME, count } from '@lolcoach/shared';
import type { DdragonMaps } from '@/lib/useDdragon';
import { useChampionDetail, type ChampionDetail } from '@/lib/useExplorer';
import { num, pct } from '@/lib/format';
import { Panel } from '@/components/ui/kit/Panel';
import { RuneTree } from '@/components/ui/kit/RuneTree';
import { ItemChain } from '@/components/ui/kit/ItemChain';
import { SkillPriority, type SkillKey } from '@/components/ui/kit/SkillGrid';
import { GameImage } from '@/components/ui/GameImage';

const keys = (k: string | undefined) => (k ? k.split(',').map(Number) : []);

/** Qué de cada columna difiere de la otra, para resaltarlo («distinto») sin obligar a comparar a ojo. */
function diffs(a: ChampionDetail, b: ChampionDetail) {
  const core = (d: ChampionDetail) => d.core.map((c) => c.key).join('>');
  return {
    runes: a.runePages[0]?.key !== b.runePages[0]?.key,
    spells: a.spells[0]?.key !== b.spells[0]?.key,
    start: a.startItems[0]?.key !== b.startItems[0]?.key,
    core: core(a) !== core(b),
    boots: a.boots[0]?.key !== b.boots[0]?.key,
    skills: a.skillOrder[0]?.key !== b.skillOrder[0]?.key,
  };
}

function Tag({ on }: { on: boolean }) {
  return on ? (
    <span className="rounded border border-accent/50 bg-accent/10 px-1.5 text-[10px] font-semibold uppercase text-accent">
      distinto
    </span>
  ) : null;
}

function Column({
  d,
  profile,
  other,
  maps,
}: {
  d: ChampionDetail | null | undefined;
  profile: string;
  other: ChampionDetail | null | undefined;
  maps: DdragonMaps;
}) {
  const name = PROFILE_NAME[profile as keyof typeof PROFILE_NAME] ?? profile;
  if (d === undefined)
    return (
      <Panel title={name}>
        <div className="skeleton h-40" aria-busy="true" />
      </Panel>
    );
  if (d === null || d.games === 0)
    return (
      <Panel title={name} testId={`compare-${profile}`}>
        <p className="text-sm text-dim" data-testid="compare-empty">
          Todavía no hay muestra de «{name}» para este campeón y rol.
        </p>
      </Panel>
    );
  const df = other && other.games > 0 ? diffs(d, other) : null;
  const top = d.runePages[0] ? parseRunePageKey(d.runePages[0].key) : null;
  const spells = keys(d.spells[0]?.key);
  const skills = (d.skillOrder[0]?.key ?? '')
    .split('>')
    .filter((k): k is SkillKey => ['Q', 'W', 'E', 'R'].includes(k));
  return (
    <Panel
      title={name}
      aside={`${pct(d.winrate)} · n=${num(d.games)}`}
      testId={`compare-${profile}`}
    >
      <div className="flex flex-col gap-3">
        <div>
          <div className="mb-1 flex items-center gap-2 text-xs font-semibold text-dim">
            Runas <Tag on={!!df?.runes} />
          </div>
          {top && (
            <RuneTree
              primary={maps.trees.get(top.primaryStyleId)}
              secondary={maps.trees.get(top.subStyleId)}
              selected={[...top.primaryPerkIds, ...top.subPerkIds]}
              shards={top.shardIds}
            />
          )}
          {d.runePages[0] && (
            <p className="num mt-1 text-xs text-dim">
              {pct(d.runePages[0].winrate)} · {count(d.runePages[0].games, 'partida', 'partidas')}
              {d.runePages[0].reliable ? '' : ' (muestra chica)'}
            </p>
          )}
        </div>
        <div>
          <div className="mb-1 flex items-center gap-2 text-xs font-semibold text-dim">
            Hechizos <Tag on={!!df?.spells} />
          </div>
          <div className="flex gap-2">
            {spells.map((id) => (
              <GameImage
                key={id}
                src={maps.spells.get(id)?.icon}
                alt={maps.spells.get(id)?.name ?? `Hechizo ${id}`}
                title={maps.spells.get(id)?.name}
                className="size-8 rounded border border-line"
              />
            ))}
          </div>
        </div>
        <div>
          <div className="mb-1 flex items-center gap-2 text-xs font-semibold text-dim">
            Iniciales <Tag on={!!df?.start} />
          </div>
          <ItemChain
            items={keys(d.startItems[0]?.key).map((id) => ({ id }))}
            itemMap={maps.items}
            size="sm"
            arrows={false}
          />
        </div>
        <div>
          <div className="mb-1 flex items-center gap-2 text-xs font-semibold text-dim">
            Core <Tag on={!!df?.core} /> <Tag on={!!df?.boots} />
          </div>
          <ItemChain
            items={[
              ...d.core.slice(0, 3).map((c) => ({
                id: Number(c.key),
                caption: `${Math.round(c.winrate * 100)} %`,
              })),
              ...(d.boots[0] ? [{ id: Number(d.boots[0].key) }] : []),
            ]}
            itemMap={maps.items}
            size="md"
          />
        </div>
        {skills.length > 0 && (
          <div>
            <div className="mb-1 flex items-center gap-2 text-xs font-semibold text-dim">
              Habilidades <Tag on={!!df?.skills} />
            </div>
            <SkillPriority order={skills} />
          </div>
        )}
      </div>
    </Panel>
  );
}

/** Recomendado (estándar) contra High elo, lado a lado, de la meta guardada. Solo informa: lo que se importa sigue siendo el perfil elegido arriba. */
export function ProfileCompare({
  championId,
  role,
  maps,
}: {
  championId: number;
  role: string;
  maps: DdragonMaps;
}) {
  const sel = { championId, role: role.toUpperCase() };
  const std = useChampionDetail(sel, 'standard');
  const high = useChampionDetail(sel, 'high_elo');
  return (
    <div className="grid gap-3 md:grid-cols-2" data-testid="profile-compare">
      <Column d={std} profile="standard" other={high} maps={maps} />
      <Column d={high} profile="high_elo" other={std} maps={maps} />
    </div>
  );
}
