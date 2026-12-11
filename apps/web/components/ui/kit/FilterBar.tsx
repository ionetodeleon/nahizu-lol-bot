'use client';

import type { ReactNode } from 'react';
import { RoleIcon } from './RoleIcon';

/** Barra de filtros común (tier list, ficha y champ select): modo con ícono, rol con ícono, y selectores. */
export function FilterBar({ children, testId }: { children: ReactNode; testId?: string }) {
  return (
    <div
      className="flex flex-wrap items-center gap-x-4 gap-y-3 rounded-xl border border-line bg-panel p-3"
      data-testid={testId}
    >
      {children}
    </div>
  );
}

function Seg<T extends string>({
  value,
  onChange,
  options,
  label,
  testId,
}: {
  value: T;
  onChange: (v: T) => void;
  options: ReadonlyArray<{ id: T; label: string; icon?: ReactNode; disabled?: boolean }>;
  label: string;
  testId?: string;
}) {
  return (
    <div
      className="flex flex-wrap gap-1 rounded-lg border border-line bg-bg p-1"
      role="group"
      aria-label={label}
      data-testid={testId}
    >
      {options.map((o) => (
        <button
          key={o.id || 'todos'}
          type="button"
          aria-pressed={value === o.id}
          disabled={o.disabled}
          title={o.label}
          onClick={() => onChange(o.id)}
          className={`flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-sm transition-colors disabled:opacity-40 ${value === o.id ? 'bg-accent/15 text-accent' : 'text-dim hover:text-ink'}`}
        >
          {o.icon}
          <span className={o.icon ? 'hidden xl:inline' : ''}>{o.label}</span>
        </button>
      ))}
    </div>
  );
}

const ROLE_OPTIONS = [
  { id: '', label: 'Todos' },
  { id: 'TOP', label: 'Superior' },
  { id: 'JUNGLE', label: 'Jungla' },
  { id: 'MIDDLE', label: 'Central' },
  { id: 'BOTTOM', label: 'Inferior' },
  { id: 'UTILITY', label: 'Soporte' },
] as const;

export function RoleFilter({
  value,
  onChange,
  disabled,
}: {
  value: string;
  onChange: (r: string) => void;
  disabled?: boolean;
}) {
  return (
    <Seg
      value={value}
      onChange={onChange}
      label="Filtrar por rol"
      testId="filter-role"
      options={ROLE_OPTIONS.map((o) => ({
        id: o.id as string,
        label: o.label,
        icon: <RoleIcon role={o.id} />,
        disabled,
      }))}
    />
  );
}

/** Modos de juego (perfil de la meta) con ícono. */
const MODE_ICON: Record<string, string> = {
  standard: '⚔',
  high_elo: '♛',
  aram: '❄',
  mayhem: '✹',
  arena: '♞',
  urf: '⚡',
};
export function ModeFilter({
  value,
  onChange,
  options,
}: {
  value: string;
  onChange: (m: string) => void;
  options: ReadonlyArray<{ id: string; label: string }>;
}) {
  return (
    <Seg
      value={value}
      onChange={onChange}
      label="Modo de juego"
      testId="filter-mode"
      options={options.map((o) => ({
        ...o,
        icon: (
          <span aria-hidden="true" className="text-base leading-none">
            {MODE_ICON[o.id] ?? '◆'}
          </span>
        ),
      }))}
    />
  );
}

/** Selector con etiqueta chica; `disabled` + `hint` para lo que todavía no tenemos (rango, región). */
export function SelectFilter({
  label,
  value,
  onChange,
  options,
  disabled,
  hint,
  testId,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  options: ReadonlyArray<{ id: string; label: string }>;
  disabled?: boolean;
  hint?: string;
  testId?: string;
}) {
  return (
    <label className="flex flex-col gap-0.5 text-xs text-dim" title={hint}>
      {label}
      <select
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
        className="rounded-lg border border-line bg-bg px-2.5 py-1.5 text-sm text-ink disabled:opacity-60"
        data-testid={testId}
      >
        {options.map((o) => (
          <option key={o.id} value={o.id}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  );
}

const RANKED = ['standard', 'high_elo'];
const RANK_LABEL: Record<string, string> = { standard: 'Esmeralda+', high_elo: 'Master+' };

/**
 * Modo, rango, región y parche de la meta guardada. Rango = el perfil de clasificatoria (Esmeralda+ o Master+);
 * parche = el vigente o el anterior; región: se guarda desde la v0.11.0, deshabilitada hasta tener muestra por región.
 */
export function ProfileFilters({
  profile,
  onProfile,
  profiles,
  patch,
  onPatch,
  patches,
  modeLabel,
}: {
  profile: string;
  onProfile: (p: string) => void;
  profiles: ReadonlyArray<{ profile: string }>;
  patch: 'current' | 'previous';
  onPatch: (p: 'current' | 'previous') => void;
  patches: ReadonlyArray<{ id: 'current' | 'previous'; patch: string }>;
  modeLabel: (profile: string) => string;
}) {
  const ids = profiles.map((p) => p.profile);
  const ranked = ids.filter((i) => RANKED.includes(i));
  const isRanked = RANKED.includes(profile);
  const modes = [
    ...(ranked.length > 0 ? [{ id: 'ranked', label: 'Clasificatoria' }] : []),
    ...ids.filter((i) => !RANKED.includes(i)).map((i) => ({ id: i, label: modeLabel(i) })),
  ];
  return (
    <>
      <ModeFilter
        value={isRanked ? 'ranked' : profile}
        onChange={(m) => onProfile(m === 'ranked' ? (ranked[0] ?? 'standard') : m)}
        options={modes.length > 0 ? modes : [{ id: 'ranked', label: 'Clasificatoria' }]}
      />
      <SelectFilter
        label="Rango"
        testId="filter-rank"
        value={isRanked ? profile : 'all'}
        onChange={onProfile}
        disabled={!isRanked || ranked.length < 2}
        hint={
          isRanked
            ? ranked.length < 2
              ? 'Todavía hay datos de un solo rango.'
              : 'Esmeralda+ es la meta estándar; Master+ es la de alto elo.'
            : 'Este modo no tiene rangos.'
        }
        options={
          isRanked
            ? ranked.map((i) => ({ id: i, label: RANK_LABEL[i] ?? i }))
            : [{ id: 'all', label: 'Todos' }]
        }
      />
      <SelectFilter
        label="Región"
        testId="filter-region"
        value="all"
        onChange={() => {}}
        disabled
        hint="Desde la v0.11.0 se guarda la región de cada partida nueva; se habilita cuando haya muestra suficiente por región."
        options={[{ id: 'all', label: 'Todas' }]}
      />
      <SelectFilter
        label="Parche"
        testId="filter-patch"
        value={patch}
        onChange={(v) => onPatch(v === 'previous' ? 'previous' : 'current')}
        disabled={patches.length < 2}
        hint={patches.length < 2 ? 'Todavía hay un solo parche con datos.' : undefined}
        options={
          patches.length > 0
            ? patches.map((p) => ({
                id: p.id,
                label: `${p.id === 'current' ? 'Vigente' : 'Anterior'} · ${p.patch}`,
              }))
            : [{ id: 'current', label: '—' }]
        }
      />
    </>
  );
}
