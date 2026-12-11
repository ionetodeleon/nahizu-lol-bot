'use client';

import { useEffect, useMemo, useState } from 'react';
import { PROFILE_NAME, type ClientCommand, type MetaProfile } from '@lolcoach/shared';
import { POSITION_LABEL, num, pct } from '@/lib/format';
import type { DdragonMaps } from '@/lib/useDdragon';
import { useTierList, type TierRow } from '@/lib/useExplorer';
import { TIER_CLASS } from '@/components/ui/kit/tone';
import { FilterBar, ModeFilter, RoleFilter, SelectFilter } from '@/components/ui/kit/FilterBar';
import { RoleIcon } from '@/components/ui/kit/RoleIcon';
import { WinRateCell } from '@/components/ui/kit/WinRateCell';
import { ChampionAvatar } from '@/components/ui/kit/ChampionAvatar';
import { ChampionDetail } from '@/components/ChampionDetail';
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
        <ChampionDetail
          sel={sel}
          profile={profile}
          maps={maps}
          inChampSelect={champSelectChampion}
          send={send}
          onBack={() => setSel(null)}
          onRole={(r) => setSel({ championId: sel.championId, role: r })}
          onProfile={setProfile}
          profiles={profiles ?? [{ profile: 'standard' }]}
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
