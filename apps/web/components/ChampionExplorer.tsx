'use client';

import { useMemo, useState } from 'react';
import {
  PROFILE_NAME,
  parseRunePageKey,
  type ClientCommand,
  type MetaProfile,
} from '@lolcoach/shared';
import { POSITION_LABEL, num, pct } from '@/lib/format';
import type { DdragonMaps } from '@/lib/useDdragon';
import { useChampionDetail, useTierList, type ExplorerRow, type TierRow } from '@/lib/useExplorer';
import { usePersonal, type PersonalTable } from '@/lib/usePersonal';
import { useEffect } from 'react';
import { GameImage } from '@/components/ui/GameImage';
import { count } from '@lolcoach/shared';
import { Panel } from '@/components/ui/kit/Panel';
import { RuneTree } from '@/components/ui/kit/RuneTree';
import { SkillPriority, type SkillKey } from '@/components/ui/kit/SkillGrid';
import { ItemChain } from '@/components/ui/kit/ItemChain';
import { MetaLinks } from '@/components/ui/MetaLinks';
import { TIER_CLASS } from '@/components/ui/kit/tone';
import { FilterBar, ModeFilter, RoleFilter, SelectFilter } from '@/components/ui/kit/FilterBar';
import { RoleIcon } from '@/components/ui/kit/RoleIcon';
import { WinRateCell } from '@/components/ui/kit/WinRateCell';
import { ChampionAvatar } from '@/components/ui/kit/ChampionAvatar';
import { mergeByChampion, type MergedRow } from '@/lib/tierRows';

const roleLabel = (r: string) =>
  r === '' ? 'Todos los roles' : (POSITION_LABEL[r.toLowerCase()] ?? r);

type SortKey = 'tier' | 'winrate' | 'share' | 'banRate' | 'games';
const TIER_RANK: Record<string, number> = { 'S+': 5, S: 4, A: 3, B: 2, C: 1 };

function TierBadge({ tier }: { tier: TierRow['tier'] }) {
  return tier ? (
    <span
      className={`inline-grid h-6 min-w-8 place-items-center rounded border px-1 text-xs font-bold ${TIER_CLASS[tier]}`}
      title="Letra de tier: win rate (ajustado por n), pick rate y ban rate, por percentil dentro del rol"
      data-testid="tier-badge"
    >
      {tier}
    </span>
  ) : (
    <span className="text-dim" title="Pocos campeones con muestra para repartir letras">
      —
    </span>
  );
}

function Block({ title, children }: { title: string; children: React.ReactNode }) {
  return <Panel title={title}>{children}</Panel>;
}

function Stat({ r, children }: { r: ExplorerRow; children: React.ReactNode }) {
  return (
    <li className="flex items-center gap-2 text-sm" data-testid="exp-row">
      <span className="min-w-0 flex-1">{children}</span>
      <span
        className="num shrink-0 text-dim"
        data-tip={r.reliable ? undefined : 'Muestra chica: dato preliminar'}
      >
        {pct(r.winrate)} · n={num(r.games)}
        {r.reliable ? '' : '*'}
      </span>
    </li>
  );
}

function Icons({ ids, maps }: { ids: number[]; maps: DdragonMaps }) {
  return (
    <span className="flex flex-wrap items-center gap-1">
      {ids.map((id, i) => {
        const it = maps.items.get(id);
        return it ? (
          <GameImage
            key={`${id}-${i}`}
            src={it.icon}
            alt={it.name}
            title={it.name}
            className="size-7 rounded border border-line"
          />
        ) : (
          <span key={`${id}-${i}`} className="size-7 rounded border border-dashed border-line" />
        );
      })}
    </span>
  );
}

function Detail({
  sel,
  profile,
  maps,
  inChampSelect,
  send,
  onBack,
}: {
  sel: { championId: number; role: string };
  profile: string;
  maps: DdragonMaps;
  inChampSelect: number | null;
  send: (c: ClientCommand) => void;
  onBack: () => void;
}) {
  const d = useChampionDetail(sel, profile);
  const champ = maps.champions.get(sel.championId);
  const { table } = usePersonal(false);
  const [mine, setMine] = useState<PersonalTable | null>(null);
  useEffect(() => {
    let live = true;
    void table({ championId: sel.championId, role: sel.role, games: 0, wins: 0 }).then(
      (t) => live && setMine(t),
    );
    return () => {
      live = false;
    };
  }, [sel.championId, sel.role, table]);
  const rune = (id: number) => maps.runes.get(id);
  const itemName = (id: number) => maps.items.get(id)?.name ?? `ítem ${id}`;

  return (
    <div className="flex flex-col gap-4" data-testid="exp-detail">
      <div className="flex flex-wrap items-center gap-4">
        <button
          type="button"
          onClick={onBack}
          className="rounded-lg border border-line px-3 py-1 text-sm hover:border-accent"
        >
          ← Volver
        </button>
        {champ && (
          <GameImage
            src={champ.icon}
            alt={champ.name}
            className="size-14 rounded-xl border border-line"
          />
        )}
        <div>
          <h2 className="text-2xl font-bold">
            {champ?.name ?? `Campeón ${sel.championId}`}{' '}
            <span className="text-lg font-normal text-dim">· {roleLabel(sel.role)}</span>{' '}
            {d && <TierBadge tier={d.tier} />}
          </h2>
          {d && (
            <p className="num text-sm text-dim">
              {pct(d.winrate)} de victorias · n={num(d.games)}
              {d.banRate !== null && ` · ${pct(d.banRate)} de bans`} · parche {d.patch} ·{' '}
              {PROFILE_NAME[d.profile as MetaProfile] ?? d.profile}
            </p>
          )}
        </div>
        {champ && <MetaLinks champion={champ} position={sel.role} />}
        {inChampSelect === sel.championId && (
          <button
            type="button"
            onClick={() => send({ type: 'import', what: 'runes' })}
            className="ml-auto rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-bg hover:opacity-90"
            data-testid="exp-import"
          >
            Importar runas
          </button>
        )}
      </div>
      {d === undefined ? (
        <div className="grid gap-3 lg:grid-cols-2" aria-busy="true">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="skeleton h-32" />
          ))}
        </div>
      ) : d === null || d.games === 0 ? (
        <p className="text-base text-dim" data-testid="exp-nodata">
          No tengo datos de este campeón en este rol y perfil todavía. Probá con otro perfil o
          esperá a que se descargue más meta.
        </p>
      ) : (
        <>
          {mine && mine.games > 0 && (
            <Block title="Tu build personal">
              <p className="num text-sm" data-testid="exp-mine">
                Jugaste {count(mine.games, 'partida', 'partidas')} con este campeón.
                {mine.keystone[0] &&
                  ` Tu runa clave más usada: ${rune(Number(mine.keystone[0].key))?.name ?? mine.keystone[0].key} (${pct(mine.keystone[0].winrate ?? 0)} en ${num(mine.keystone[0].games)}${mine.keystone[0].diff !== null ? `, ${mine.keystone[0].diff > 0 ? '+' : ''}${Math.round(mine.keystone[0].diff * 100)} contra la meta` : ''}).`}
              </p>
            </Block>
          )}
          <div className="grid gap-3 lg:grid-cols-2">
            <Block title="Runas">
              {(() => {
                const top = d.runePages[0] ? parseRunePageKey(d.runePages[0].key) : null;
                return top ? (
                  <RuneTree
                    primary={maps.trees.get(top.primaryStyleId)}
                    secondary={maps.trees.get(top.subStyleId)}
                    selected={[...top.primaryPerkIds, ...top.subPerkIds]}
                    shards={top.shardIds}
                  />
                ) : null;
              })()}
              <ul className="flex flex-col gap-2">
                {d.runePages.map((p) => {
                  const parsed = parseRunePageKey(p.key);
                  const ids = parsed ? [...parsed.primaryPerkIds, ...parsed.subPerkIds] : [];
                  return (
                    <Stat key={p.key} r={p}>
                      <span className="flex flex-wrap gap-1">
                        {ids.map((id) => {
                          const r = rune(id);
                          return r ? (
                            <GameImage
                              key={id}
                              src={r.icon}
                              alt={r.name}
                              title={r.name}
                              className="size-7 rounded-full"
                            />
                          ) : null;
                        })}
                      </span>
                    </Stat>
                  );
                })}
                {d.runePages.length === 0 && (
                  <li className="text-sm text-dim">Sin una página con muestra suficiente.</li>
                )}
              </ul>
            </Block>
            <Block title="Hechizos e iniciales">
              <ul className="flex flex-col gap-2">
                {d.spells.map((s) => (
                  <Stat key={s.key} r={s}>
                    {s.key
                      .split(',')
                      .map((n) => maps.spells.get(Number(n))?.name ?? n)
                      .join(' + ')}
                  </Stat>
                ))}
                {d.startItems.map((s) => (
                  <Stat key={s.key} r={s}>
                    <Icons ids={s.key.split(',').map(Number)} maps={maps} />
                  </Stat>
                ))}
              </ul>
            </Block>
            <Block title="Core y botas">
              <ItemChain
                items={d.core.slice(0, 3).map((c) => ({ id: Number(c.key) }))}
                itemMap={maps.items}
                size="md"
                testId="exp-core-chain"
              />
              <ul className="flex flex-col gap-2">
                {d.core.map((c) => (
                  <Stat key={`${c.step}-${c.key}`} r={c}>
                    <span className="flex items-center gap-2">
                      <span className="num text-dim">{c.step}.</span>
                      <Icons ids={[Number(c.key)]} maps={maps} /> {itemName(Number(c.key))}
                    </span>
                  </Stat>
                ))}
                {d.boots.map((b) => (
                  <Stat key={`b${b.key}`} r={b}>
                    <span className="flex items-center gap-2">
                      <Icons ids={[Number(b.key)]} maps={maps} /> {itemName(Number(b.key))}
                    </span>
                  </Stat>
                ))}
              </ul>
            </Block>
            <Block title="Situacionales por ranura">
              <div className="flex flex-col gap-2">
                {d.slots.map((s) => (
                  <div key={s.slot}>
                    <div className="text-xs text-dim">Ranura {s.slot}</div>
                    <ul className="flex flex-col gap-1">
                      {s.options.slice(0, 3).map((o) => (
                        <Stat key={o.key} r={o}>
                          <span className="flex items-center gap-2">
                            <Icons ids={[Number(o.key)]} maps={maps} /> {itemName(Number(o.key))}
                          </span>
                        </Stat>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            </Block>
            <Block title="Orden de habilidades">
              <ul className="flex flex-col gap-2">
                {d.skillOrder.map((s) => (
                  <Stat key={s.key} r={s}>
                    <SkillPriority
                      order={s.key
                        .split('>')
                        .filter((k): k is SkillKey => ['Q', 'W', 'E', 'R'].includes(k))}
                    />
                  </Stat>
                ))}
              </ul>
            </Block>
            <Block title="Emparejamientos">
              {d.bestMatchups.length + d.worstMatchups.length === 0 ? (
                <p className="text-sm text-dim">
                  Todavía no hay emparejamientos con muestra (se juntan con las partidas nuevas).
                </p>
              ) : (
                <div className="grid gap-3 sm:grid-cols-2">
                  {(
                    [
                      ['Mejores', d.bestMatchups],
                      ['Peores', d.worstMatchups],
                    ] as const
                  ).map(([t, rows]) => (
                    <div key={t}>
                      <div className="mb-1 text-xs text-dim">{t}</div>
                      <ul className="flex flex-col gap-1">
                        {rows.map((m) => (
                          <Stat key={m.key} r={m}>
                            {maps.champions.get(Number(m.key))?.name ?? `Campeón ${m.key}`}
                          </Stat>
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>
              )}
            </Block>
          </div>
          <p className="text-xs text-dim">
            «*» = muestra chica (dato preliminar). Todo sale de la meta guardada en este equipo.
          </p>
        </>
      )}
    </div>
  );
}

/** Explorador de campeones: tier list por rol y perfil/modo, y el detalle de cada campeón con su meta completa. Funciona sin internet. */
export function ChampionExplorer({
  maps,
  champSelectChampion,
  send,
  initialQuery = '',
}: {
  maps: DdragonMaps;
  /** Campeón elegido en el champ select (para ofrecer «Importar runas»). */
  champSelectChampion: number | null;
  send: (c: ClientCommand) => void;
  /** Texto que viene del buscador de la barra superior. */
  initialQuery?: string;
}) {
  const [profile, setProfile] = useState('standard');
  const [role, setRole] = useState('');
  const [q, setQ] = useState(initialQuery);
  useEffect(() => setQ(initialQuery), [initialQuery]);
  const [view, setView] = useState<'tabla' | 'grilla'>('tabla');
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: 'winrate', dir: -1 });
  const [sel, setSel] = useState<{ championId: number; role: string } | null>(null);
  const { profiles, tier } = useTierList(profile, role);
  const modeProfile = profile === 'aram' || profile === 'mayhem' || profile === 'urf';

  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const merged = mergeByChampion(tier?.rows ?? [], role === '' && !modeProfile);
    const list = merged.filter(
      (r) =>
        !needle || (maps.champions.get(r.championId)?.name ?? '').toLowerCase().includes(needle),
    );
    const val = (r: MergedRow) =>
      sort.key === 'tier'
        ? (TIER_RANK[r.tier ?? ''] ?? 0)
        : sort.key === 'banRate'
          ? (r.banRate ?? -1)
          : r[sort.key];
    return [...list].sort((a, b) => (val(a) - val(b)) * sort.dir);
  }, [tier, q, sort, maps.champions, role, modeProfile]);

  if (sel)
    return (
      <div className="p-3 sm:p-6">
        <Detail
          sel={sel}
          profile={profile}
          maps={maps}
          inChampSelect={champSelectChampion}
          send={send}
          onBack={() => setSel(null)}
        />
      </div>
    );

  const th = (key: SortKey, label: string) => (
    <th scope="col" className="px-2 py-2 text-right font-normal">
      <button
        type="button"
        onClick={() => setSort((s) => ({ key, dir: s.key === key ? (-s.dir as 1 | -1) : -1 }))}
        className="rounded px-1 text-dim hover:text-ink"
        aria-label={`Ordenar por ${label}`}
      >
        {label}
        {sort.key === key ? (sort.dir === -1 ? ' ▼' : ' ▲') : ''}
      </button>
    </th>
  );

  return (
    <div className="flex flex-col gap-4 p-3 sm:p-6" data-testid="explorer">
      <FilterBar testId="exp-filters">
        <ModeFilter
          value={profile}
          onChange={(v) => {
            setProfile(v);
            if (['aram', 'mayhem', 'urf', 'arena'].includes(v)) setRole('');
          }}
          options={(profiles ?? [{ profile: 'standard', patch: '', games: 0 }]).map((p) => ({
            id: p.profile,
            label: PROFILE_NAME[p.profile as MetaProfile] ?? p.profile,
          }))}
        />
        {!modeProfile && <RoleFilter value={role} onChange={setRole} />}
        <SelectFilter
          label="Rango"
          value="all"
          onChange={() => {}}
          disabled
          hint="Por ahora la meta junta todos los rangos de la liga elegida en Configuración."
          options={[{ id: 'all', label: 'Todos' }]}
        />
        <SelectFilter
          label="Región"
          value="all"
          onChange={() => {}}
          disabled
          hint="Por ahora la meta junta las regiones configuradas, sin separarlas."
          options={[{ id: 'all', label: 'Todas' }]}
        />
        <SelectFilter
          label="Parche"
          value="cur"
          onChange={() => {}}
          disabled
          options={[{ id: 'cur', label: tier?.patch ? tier.patch : '—' }]}
        />
        <input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Buscar campeón…"
          aria-label="Buscar campeón"
          className="min-w-0 flex-1 rounded-lg border border-line bg-bg px-3 py-2 sm:max-w-xs"
          data-testid="exp-search"
        />
        <div
          className="ml-auto flex gap-1 rounded-lg border border-line bg-bg p-1"
          role="group"
          aria-label="Vista"
        >
          {(['tabla', 'grilla'] as const).map((v) => (
            <button
              key={v}
              type="button"
              aria-pressed={view === v}
              onClick={() => setView(v)}
              className={`rounded-md px-2.5 py-1.5 text-sm ${view === v ? 'bg-accent/15 text-accent' : 'text-dim hover:text-ink'}`}
              data-testid={`exp-view-${v}`}
            >
              {v === 'tabla' ? 'Tabla' : 'Grilla'}
            </button>
          ))}
        </div>
      </FilterBar>
      {tier === null ? (
        <div className="flex flex-col gap-2" aria-busy="true">
          {Array.from({ length: 8 }, (_, i) => (
            <div key={i} className="skeleton h-10" />
          ))}
        </div>
      ) : rows.length === 0 ? (
        <p className="text-base text-dim" data-testid="exp-empty">
          {tier.rows.length === 0
            ? 'Todavía no hay meta descargada para este perfil. Abrí Configuración → «Buscar ahora» para bajarla.'
            : 'Ningún campeón coincide con la búsqueda.'}
        </p>
      ) : view === 'grilla' ? (
        <div
          className="grid grid-cols-[repeat(auto-fill,minmax(5.5rem,1fr))] gap-x-3 gap-y-4 rounded-xl border border-line bg-panel p-4"
          data-testid="exp-grid"
        >
          {rows.map((r) => {
            const c = maps.champions.get(r.championId);
            return (
              <button
                key={`${r.championId}-${r.role}`}
                type="button"
                onClick={() => setSel({ championId: r.championId, role: r.role })}
                className="flex flex-col items-center gap-1.5 rounded-lg p-1 text-center hover:bg-raised/60"
                data-testid="exp-champ"
              >
                <ChampionAvatar
                  src={c?.icon}
                  name={c?.name ?? `Campeón ${r.championId}`}
                  size="lg"
                  corner={r.tier ? <TierBadge tier={r.tier} /> : undefined}
                />
                <span className="w-full truncate text-xs font-semibold">
                  {c?.name ?? `Campeón ${r.championId}`}
                </span>
              </button>
            );
          })}
        </div>
      ) : (
        <div className="overflow-auto rounded-xl border border-line bg-panel">
          <table className="num w-full text-left text-sm" data-testid="exp-table">
            <thead className="sticky top-0 border-b border-line bg-panel text-xs uppercase tracking-wide">
              <tr>
                <th scope="col" className="w-10 px-3 py-2.5 text-right font-normal text-dim">
                  #
                </th>
                <th scope="col" className="px-2 py-2.5 font-normal text-dim">
                  Campeón
                </th>
                {!modeProfile && (
                  <th scope="col" className="px-2 py-2.5 font-normal text-dim">
                    Rol
                  </th>
                )}
                {th('tier', 'Tier')}
                {th('winrate', 'Win rate')}
                {th('share', 'Pick rate')}
                {th('banRate', 'Ban rate')}
                {th('games', 'Partidas')}
              </tr>
            </thead>
            <tbody>
              {rows.map((r: MergedRow, idx) => {
                const c = maps.champions.get(r.championId);
                return (
                  <tr
                    key={`${r.championId}-${r.role}`}
                    className="border-b border-line/60 hover:bg-raised/50"
                  >
                    <td className="px-3 py-2 text-right text-dim">{idx + 1}</td>
                    <td className="px-2 py-2">
                      <button
                        type="button"
                        onClick={() => setSel({ championId: r.championId, role: r.role })}
                        className="flex items-center gap-3 rounded-md text-left hover:text-accent"
                        data-testid="exp-champ"
                      >
                        <ChampionAvatar src={c?.icon} name={c?.name ?? `Campeón ${r.championId}`} />
                        <span className="font-semibold">
                          {c?.name ?? `Campeón ${r.championId}`}
                        </span>
                      </button>
                    </td>
                    {!modeProfile && (
                      <td className="px-2 py-2 text-dim">
                        <span className="flex items-center gap-2" title={roleLabel(r.role)}>
                          <RoleIcon role={r.role} />
                          {r.otherRoles.length > 0 && (
                            <span
                              className="rounded border border-line px-1 text-[11px]"
                              title={`También con muestra en: ${r.otherRoles.map(roleLabel).join(', ')}`}
                              data-testid="exp-more-roles"
                            >
                              +{r.otherRoles.length} {r.otherRoles.length === 1 ? 'rol' : 'roles'}
                            </span>
                          )}
                        </span>
                      </td>
                    )}
                    <td className="px-2 py-2 text-right">
                      <TierBadge tier={r.tier} />
                    </td>
                    <td className="px-2 py-2 text-right">
                      <WinRateCell value={r.winrate} />
                    </td>
                    <td className="px-2 py-2 text-right text-dim">{pct(r.share)}</td>
                    <td className="px-2 py-2 text-right text-dim">
                      {r.banRate === null ? '—' : pct(r.banRate)}
                    </td>
                    <td className="px-2 py-2 text-right text-dim">{num(r.games)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <p className="text-xs text-dim">
        Datos de la meta guardada en este equipo (parche {tier?.patch || '—'}). La letra de tier
        sale del win rate (ajustado por cantidad de partidas), el uso en el rol y{' '}
        {tier?.usedBans
          ? 'el ban rate'
          : 'el ban rate cuando haya bans guardados (todavía no: se juntan con las partidas nuevas, así que por ahora la letra usa solo win rate y uso)'}
        .
      </p>
    </div>
  );
}
