'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  PROFILE_NAME,
  count,
  parseRunePageKey,
  type ClientCommand,
  type MetaProfile,
} from '@lolcoach/shared';
import { POSITION_LABEL, num, pct, championName } from '@/lib/format';
import type { DdragonMaps } from '@/lib/useDdragon';
import {
  useChampionDetail,
  type PatchChoice,
  useTierList,
  type ChampionDetail as Detail,
  type ExplorerRow,
} from '@/lib/useExplorer';
import { useAbilities } from '@/lib/useAbilities';
import { usePersonal, type PersonalTable } from '@/lib/usePersonal';
import { GameImage } from '@/components/ui/GameImage';
import { MetaLinks } from '@/components/ui/MetaLinks';
import { Panel } from '@/components/ui/kit/Panel';
import { PillTabs } from '@/components/ui/kit/Tabs';
import { RuneTree } from '@/components/ui/kit/RuneTree';
import { ItemChain } from '@/components/ui/kit/ItemChain';
import { FilterBar, ProfileFilters, RoleFilter } from '@/components/ui/kit/FilterBar';
import { WinRateCell } from '@/components/ui/kit/WinRateCell';
import { ChampionAvatar } from '@/components/ui/kit/ChampionAvatar';
import { GameIcon } from '@/components/ui/kit/GameIcon';
import { TIER_CLASS } from '@/components/ui/kit/tone';
import {
  AbilityStrip,
  ItemColumn,
  ItemIcon,
  MatchupCard,
  SkillPathGrid,
  SkillPriorityIcons,
  SpellPair,
} from '@/components/ui/kit/BuildParts';

const roleLabel = (r: string) => (r === '' ? 'Todos' : (POSITION_LABEL[r.toLowerCase()] ?? r));
const TIER_RANK: Record<string, number> = { 'S+': 5, S: 4, A: 3, B: 2, C: 1 };

function TierBadge({ tier }: { tier: Detail['tier'] }) {
  return tier ? (
    <span
      className={`inline-grid h-6 min-w-7 place-items-center rounded border px-1 text-xs font-bold ${TIER_CLASS[tier]}`}
      title="Letra de tier: win rate (ajustado por n), pick rate y ban rate, por percentil dentro del rol"
      data-testid="tier-badge"
    >
      {tier}
    </span>
  ) : (
    <span className="text-dim">—</span>
  );
}

/** Encabezado de panel: barra de acento + título + dato resumen a la derecha («51,7 % WR (11.703 partidas)»). */
const summary = (r: ExplorerRow | undefined) =>
  r ? (
    <span className="num">
      <WinRateCell value={r.winrate} /> WR ({count(r.games, 'partida', 'partidas', num(r.games))})
    </span>
  ) : undefined;

/** Ficha del campeón estilo U.GG: encabezado, filtros, franja de stats, variantes de build y los bloques de runas, hechizos, habilidades e ítems. */
export function ChampionDetail({
  sel,
  profile,
  maps,
  inChampSelect,
  send,
  onBack,
  onRole,
  onProfile,
  profiles,
  patch,
  onPatch,
}: {
  sel: { championId: number; role: string };
  profile: string;
  maps: DdragonMaps;
  inChampSelect: number | null;
  send: (c: ClientCommand) => void;
  onBack: () => void;
  onRole: (role: string) => void;
  onProfile: (profile: string) => void;
  profiles: ReadonlyArray<{
    profile: string;
    patches?: ReadonlyArray<{ id: PatchChoice; patch: string }>;
  }>;
  patch: PatchChoice;
  onPatch: (p: PatchChoice) => void;
}) {
  const d = useChampionDetail(sel, profile, patch);
  const { tier } = useTierList(profile, sel.role, patch);
  const champ = maps.champions.get(sel.championId);
  const abilities = useAbilities(sel.championId);
  const { table } = usePersonal(false);
  const [mine, setMine] = useState<PersonalTable | null>(null);
  const [tab, setTab] = useState<'build' | 'vs' | 'stats'>('build');
  const [variant, setVariant] = useState(0);
  useEffect(() => setVariant(0), [sel.championId, sel.role, profile]);
  useEffect(() => {
    let live = true;
    void table({ championId: sel.championId, role: sel.role, games: 0, wins: 0 }).then(
      (t) => live && setMine(t),
    );
    return () => {
      live = false;
    };
  }, [sel.championId, sel.role, table]);

  const modeProfile = ['aram', 'mayhem', 'urf', 'arena'].includes(profile);
  const row = tier?.rows.find((r) => r.championId === sel.championId && r.role === sel.role);
  const rank = useMemo(() => {
    if (!tier || !row) return null;
    const sorted = [...tier.rows].sort(
      (a, b) =>
        (TIER_RANK[b.tier ?? ''] ?? 0) - (TIER_RANK[a.tier ?? ''] ?? 0) || b.winrate - a.winrate,
    );
    return { pos: sorted.findIndex((r) => r === row) + 1, of: sorted.length };
  }, [tier, row]);

  // Variantes: la página de runas más jugada («Recomendado») y las alternativas por piedra angular distinta.
  const variants = useMemo(() => {
    const out: Array<{ label: string; page: ExplorerRow; keystone: number }> = [];
    const seen = new Set<number>();
    for (const p of d?.runePages ?? []) {
      const parsed = parseRunePageKey(p.key);
      const ks = parsed?.primaryPerkIds[0];
      if (!ks || seen.has(ks)) continue;
      seen.add(ks);
      out.push({
        label: out.length === 0 ? 'Recomendado' : (maps.runes.get(ks)?.name ?? 'Alternativa'),
        page: p,
        keystone: ks,
      });
    }
    return out;
  }, [d, maps.runes]);
  const v = variants[Math.min(variant, Math.max(variants.length - 1, 0))];
  const pageParsed = v ? parseRunePageKey(v.page.key) : null;
  const otherPages = (d?.runePages ?? []).filter((p) => p !== v?.page);
  const priority =
    d?.skillOrder[0]?.key
      .split('>')
      .filter((k): k is 'Q' | 'W' | 'E' => ['Q', 'W', 'E'].includes(k)) ?? [];
  const topSpell = d?.spells[0];
  const spellIds = (r: ExplorerRow) => r.key.split(',').map(Number);

  const opts = (rows: ExplorerRow[]) =>
    rows.map((r) => ({
      itemId: Number(r.key),
      winrate: r.winrate,
      games: r.games,
      reliable: r.reliable,
    }));
  const startItems = d?.startItems[0];
  const startIds = startItems ? startItems.key.split(',').map(Number) : [];
  const startCounts = startIds.reduce<Map<number, number>>(
    (m, id) => m.set(id, (m.get(id) ?? 0) + 1),
    new Map(),
  );

  return (
    <div className="flex flex-col gap-5" data-testid="exp-detail">
      {/* Encabezado */}
      <div className="flex flex-wrap items-center gap-5">
        <button
          type="button"
          onClick={onBack}
          className="rounded-lg border border-line px-3 py-1.5 text-sm hover:border-accent"
        >
          ← Volver
        </button>
        <ChampionAvatar
          src={champ?.icon}
          name={championName(maps, sel.championId)}
          size="xl"
          corner={d ? <TierBadge tier={d.tier} /> : undefined}
        />
        <div className="flex min-w-0 flex-col gap-2">
          <div className="flex flex-wrap items-center gap-3">
            <h2 className="text-2xl font-bold">
              Build de {championName(maps, sel.championId)}
              {!modeProfile && (
                <span className="font-normal text-dim"> para {roleLabel(sel.role)}</span>
              )}
            </h2>
            {d && (
              <span className="rounded-md border border-line bg-panel2 px-2 py-1 text-xs">
                Parche {d.patch}
              </span>
            )}
          </div>
          <AbilityStrip abilities={abilities} />
        </div>
        <div className="ml-auto flex flex-wrap items-center gap-3">
          {champ && <MetaLinks champion={champ} position={sel.role} />}
        </div>
      </div>

      <div className="max-w-md">
        <PillTabs
          label="Secciones de la ficha"
          value={tab}
          onChange={setTab}
          testId="detail-tabs"
          tabs={[
            { id: 'build', label: 'Build' },
            { id: 'vs', label: 'Enfrentamientos' },
            { id: 'stats', label: 'Estadísticas' },
          ]}
        />
      </div>

      <FilterBar testId="detail-filters">
        <ProfileFilters
          profile={profile}
          onProfile={onProfile}
          profiles={profiles}
          patch={patch}
          onPatch={onPatch}
          patches={profiles.find((p) => p.profile === profile)?.patches ?? []}
          modeLabel={(p) => PROFILE_NAME[p as MetaProfile] ?? p}
        />
        {!modeProfile && <RoleFilter value={sel.role} onChange={(r) => r && onRole(r)} />}
      </FilterBar>

      {/* Franja de stats */}
      {d && d.games > 0 && (
        <dl
          className="grid grid-cols-3 gap-px overflow-hidden rounded-xl border border-line bg-line sm:grid-cols-6"
          data-testid="stat-strip"
        >
          {[
            ['Tier', <TierBadge key="t" tier={d.tier} />],
            ['Win rate', <WinRateCell key="w" value={d.winrate} />],
            [
              'Puesto',
              rank ? (
                <span key="r" className="num">
                  {rank.pos} / {rank.of}
                </span>
              ) : (
                '—'
              ),
            ],
            [
              'Pick rate',
              row ? (
                <span key="p" className="num">
                  {pct(row.share)}
                </span>
              ) : (
                '—'
              ),
            ],
            [
              'Ban rate',
              d.banRate === null ? (
                '—'
              ) : (
                <span key="b" className="num">
                  {pct(d.banRate)}
                </span>
              ),
            ],
            [
              'Partidas',
              <span key="n" className="num">
                {num(d.games)}
              </span>,
            ],
          ].map(([k, val]) => (
            <div key={String(k)} className="flex flex-col items-center gap-1 bg-panel px-3 py-3">
              <dt className="text-xs text-dim">{k}</dt>
              <dd className="text-lg font-semibold">{val}</dd>
            </div>
          ))}
        </dl>
      )}

      {d === undefined ? (
        <div className="grid gap-4 lg:grid-cols-2" aria-busy="true">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="skeleton h-40" />
          ))}
        </div>
      ) : d === null || d.games === 0 ? (
        <p className="text-base text-dim" data-testid="exp-nodata">
          No tengo datos de este campeón en este rol y perfil todavía. Probá con otro rol o perfil,
          o esperá a que se descargue más meta.
        </p>
      ) : tab === 'vs' ? (
        <Panel title="Enfrentamientos" aside="Muestras chicas con *">
          {d.bestMatchups.length + d.worstMatchups.length === 0 ? (
            <p className="text-sm text-dim">
              Todavía no hay enfrentamientos con muestra (se juntan con las partidas nuevas).
            </p>
          ) : (
            <div className="flex flex-col gap-5">
              {(
                [
                  ['Más difíciles', d.worstMatchups],
                  ['Más fáciles', d.bestMatchups],
                ] as const
              ).map(([t, rows]) => (
                <div key={t} className="flex flex-col gap-2">
                  <h4 className="text-sm font-semibold">{t}</h4>
                  <div className="flex flex-wrap gap-3">
                    {rows.map((m) => {
                      const c = maps.champions.get(Number(m.key));
                      return (
                        <MatchupCard
                          key={m.key}
                          icon={c?.icon}
                          name={championName(maps, Number(m.key))}
                          winrate={m.winrate}
                          games={m.games}
                          reliable={m.reliable}
                        />
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}
        </Panel>
      ) : tab === 'stats' ? (
        <Panel title="Estadísticas">
          <dl className="grid gap-x-8 gap-y-2 text-sm sm:grid-cols-2">
            <div className="flex justify-between">
              <dt className="text-dim">Perfil</dt>
              <dd>{PROFILE_NAME[d.profile as MetaProfile] ?? d.profile}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-dim">Parche</dt>
              <dd>{d.patch}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-dim">Win rate</dt>
              <dd>
                <WinRateCell value={d.winrate} />
              </dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-dim">Partidas</dt>
              <dd className="num">{num(d.games)}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-dim">Ban rate</dt>
              <dd className="num">{d.banRate === null ? '—' : pct(d.banRate)}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-dim">Piedras angulares</dt>
              <dd className="num">{d.keystone.length}</dd>
            </div>
          </dl>
          {mine && mine.games > 0 && (
            <p className="num text-sm" data-testid="exp-mine">
              Tu build personal: jugaste {count(mine.games, 'partida', 'partidas')} con este campeón
              {mine.keystone[0] &&
                `. Tu runa clave más usada: ${maps.runes.get(Number(mine.keystone[0].key))?.name ?? 'una runa'} (${pct(mine.keystone[0].winrate ?? 0)} en ${num(mine.keystone[0].games)}).`}
            </p>
          )}
          <p className="text-xs text-dim">
            Todo sale de la meta guardada en este equipo. Rango y región todavía no se separan.
          </p>
        </Panel>
      ) : (
        <>
          {/* Variantes + importar */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div
              className="flex flex-wrap gap-2"
              role="tablist"
              aria-label="Variantes de build"
              data-testid="variants"
            >
              {variants.slice(0, 4).map((x, i) => {
                const ks = maps.runes.get(x.keystone);
                return (
                  <button
                    key={x.keystone}
                    type="button"
                    role="tab"
                    aria-selected={i === variant}
                    onClick={() => setVariant(i)}
                    className={`flex items-center gap-2 rounded-lg border px-3 py-1.5 text-sm ${i === variant ? 'border-accent bg-accent/10 text-accent' : 'border-line text-dim hover:text-ink'}`}
                  >
                    <GameIcon src={ks?.icon} name={ks?.name ?? x.label} size="xs" shape="round" />
                    {x.label}
                  </button>
                );
              })}
            </div>
            {inChampSelect === sel.championId && (
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => send({ type: 'import', what: 'runes' })}
                  className="rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-bg hover:opacity-90"
                  data-testid="exp-import"
                >
                  Importar runas
                </button>
                <button
                  type="button"
                  onClick={() => send({ type: 'import', what: 'itemset' })}
                  className="rounded-lg border border-accent px-4 py-2 text-sm font-semibold text-accent hover:bg-accent/10"
                  data-testid="exp-import-items"
                >
                  Importar ítems
                </button>
              </div>
            )}
          </div>

          <div className="grid gap-4 lg:grid-cols-[3fr_2fr]">
            <Panel title="Runas" aside={summary(v?.page)}>
              {pageParsed ? (
                <RuneTree
                  primary={maps.trees.get(pageParsed.primaryStyleId)}
                  secondary={maps.trees.get(pageParsed.subStyleId)}
                  selected={[...pageParsed.primaryPerkIds, ...pageParsed.subPerkIds]}
                  shards={pageParsed.shardIds}
                />
              ) : (
                <p className="text-sm text-dim">Sin una página con muestra suficiente.</p>
              )}
              {otherPages.length > 0 && (
                <details
                  className="rounded-lg border border-line bg-panel2 p-3"
                  data-testid="other-rune-pages"
                >
                  <summary className="cursor-pointer text-sm font-semibold">
                    Otras páginas ({otherPages.length})
                  </summary>
                  <ul className="mt-3 flex flex-col gap-3">
                    {otherPages.map((p) => {
                      const parsed = parseRunePageKey(p.key);
                      const ids = parsed ? [...parsed.primaryPerkIds, ...parsed.subPerkIds] : [];
                      return (
                        <li key={p.key} className="flex items-center gap-3">
                          <span className="flex flex-wrap gap-2">
                            {ids.map((id) => {
                              const r = maps.runes.get(id);
                              return r ? (
                                <GameImage
                                  key={id}
                                  src={r.icon}
                                  alt={r.name}
                                  title={`${r.name}: ${r.shortDesc.replace(/<[^>]+>/g, '')}`}
                                  className="size-8 rounded-full"
                                />
                              ) : null;
                            })}
                          </span>
                          <span className="num ml-auto text-sm">
                            <WinRateCell value={p.winrate} />{' '}
                            <span className="text-dim">· {num(p.games)}</span>
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                </details>
              )}
            </Panel>

            <div className="flex flex-col gap-4">
              <Panel title="Hechizos de invocador" aside={summary(topSpell)}>
                {topSpell ? (
                  <SpellPair ids={spellIds(topSpell)} spells={maps.spells} />
                ) : (
                  <p className="text-sm text-dim">Sin datos.</p>
                )}
                {d.spells.length > 1 && (
                  <details
                    className="rounded-lg border border-line bg-panel2 p-3"
                    data-testid="other-spells"
                  >
                    <summary className="cursor-pointer text-sm font-semibold">
                      Otras opciones ({d.spells.length - 1})
                    </summary>
                    <ul className="mt-3 flex flex-col gap-2">
                      {d.spells.slice(1).map((s) => (
                        <li key={s.key} className="flex items-center gap-3">
                          <SpellPair
                            ids={spellIds(s)}
                            spells={maps.spells}
                            winrate={s.winrate}
                            games={s.games}
                          />
                        </li>
                      ))}
                    </ul>
                  </details>
                )}
              </Panel>
              <Panel title="Habilidades" aside={summary(d.skillOrder[0])}>
                {priority.length === 3 ? (
                  <>
                    <h4 className="text-xs font-semibold uppercase tracking-wide text-dim">
                      Prioridad
                    </h4>
                    <SkillPriorityIcons order={priority} abilities={abilities} />
                  </>
                ) : (
                  <p className="text-sm text-dim">Sin datos.</p>
                )}
              </Panel>
            </div>
          </div>

          {priority.length === 3 && (
            <Panel
              title="Orden de subida"
              aside={
                d.skillPath && d.skillPath[0]
                  ? `${pct(d.skillPath[0].winrate, 1)} WR (${count(d.skillPath[0].games, 'partida', 'partidas', num(d.skillPath[0].games))})`
                  : undefined
              }
            >
              <SkillPathGrid
                priority={priority}
                abilities={abilities}
                real={d.skillPath ?? null}
                fromStandard={d.skillPathSource === 'standard'}
              />
            </Panel>
          )}

          {/* Ítems en columnas */}
          <Panel title="Ítems" aside={summary(d.core[0])}>
            <div
              className="grid gap-x-6 gap-y-5 sm:grid-cols-2 lg:grid-cols-5"
              data-testid="item-columns"
            >
              <div className="flex min-w-0 flex-col gap-2.5">
                <h4 className="border-l-[3px] border-accent pl-2 text-xs font-semibold uppercase tracking-[0.12em]">
                  Iniciales
                </h4>
                {startItems ? (
                  <>
                    <div className="flex gap-2">
                      {[...startCounts].map(([id, n]) => (
                        <ItemIcon
                          key={id}
                          id={id}
                          items={maps.items}
                          size="lg"
                          badge={n > 1 ? `×${n}` : undefined}
                        />
                      ))}
                    </div>
                    <div className="num leading-tight">
                      <WinRateCell value={startItems.winrate} />
                      <div className="text-xs text-dim">
                        {count(startItems.games, 'partida', 'partidas', num(startItems.games))}
                      </div>
                    </div>
                  </>
                ) : (
                  <p className="text-xs text-dim">Sin muestra suficiente.</p>
                )}
              </div>
              <div className="flex min-w-0 flex-col gap-2.5">
                <h4 className="border-l-[3px] border-accent pl-2 text-xs font-semibold uppercase tracking-[0.12em]">
                  Core
                </h4>
                <ItemChain
                  items={d.core.slice(0, 3).map((c) => ({ id: Number(c.key) }))}
                  itemMap={maps.items}
                  size="md"
                  testId="exp-core-chain"
                />
                {d.core[0] && (
                  <div className="num leading-tight">
                    <WinRateCell value={d.core[0].winrate} />
                    <div className="text-xs text-dim">
                      {count(d.core[0].games, 'partida', 'partidas', num(d.core[0].games))}
                    </div>
                  </div>
                )}
                {d.boots.length > 0 && (
                  <div className="mt-1 flex flex-col gap-1.5">
                    <span className="text-xs text-dim">Botas</span>
                    {d.boots.slice(0, 2).map((b) => (
                      <div key={b.key} className="flex items-center gap-2">
                        <ItemIcon id={Number(b.key)} items={maps.items} />
                        <span className="num text-xs">
                          <WinRateCell value={b.winrate} />{' '}
                          <span className="text-dim">· {num(b.games)}</span>
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
              {[4, 5, 6].map((n) => {
                const s = d.slots.find((x) => x.slot === n);
                return (
                  <ItemColumn
                    key={n}
                    title={`${n}.º ítem`}
                    options={opts(s?.options ?? [])}
                    items={maps.items}
                    hint="Sin muestra suficiente."
                  />
                );
              })}
            </div>
          </Panel>
          <p className="text-xs text-dim">
            «*» = muestra chica (dato preliminar). Todo sale de la meta guardada en este equipo. Win
            rate de ítems de Arena no se muestra.
          </p>
        </>
      )}
    </div>
  );
}
