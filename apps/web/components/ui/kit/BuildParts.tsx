'use client';

import type { ItemLite, SummonerSpell } from '@lolcoach/shared';
import { count } from '@lolcoach/shared';
import type { ReactNode } from 'react';
import { num, pct } from '@/lib/format';
import { abilityTip, deriveSkillLevels, type Ability } from '@/lib/useAbilities';
import { GameImage } from '../GameImage';
import { GameIcon } from './GameIcon';
import { TEXT, wrTone } from './tone';
import { WinRateCell } from './WinRateCell';

/** Tooltip de un ítem: nombre y costo. */
export const itemTip = (it: ItemLite | undefined, id: number): string =>
  it
    ? `${it.name}${it.goldTotal ? ` · ${num(it.goldTotal)} de oro` : ''}`
    : `ítem desconocido (${id})`;

/** Tooltip de un hechizo de invocador: nombre, enfriamiento y descripción corta. */
export const spellTip = (s: SummonerSpell | undefined, id: number | string): string =>
  s
    ? `${s.name} · enfriamiento ${s.cooldown} s — ${s.description
        .replace(/<[^>]+>/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()}`
    : `hechizo ${id}`;

/** Ícono de ítem con tooltip (nombre y costo). */
export function ItemIcon({
  id,
  items,
  size = 'md',
  badge,
}: {
  id: number;
  items: ReadonlyMap<number, ItemLite>;
  size?: 'sm' | 'md' | 'lg';
  badge?: ReactNode;
}) {
  const it = items.get(id);
  return (
    <span className="relative inline-block shrink-0" title={itemTip(it, id)}>
      <GameIcon src={it?.icon} name={itemTip(it, id)} size={size} />
      {badge && (
        <span className="num absolute -bottom-1 -right-1 rounded bg-bg px-1 text-[10px] font-bold ring-1 ring-line">
          {badge}
        </span>
      )}
    </span>
  );
}

const ABILITY_PX = { sm: 'size-7', md: 'size-9', lg: 'size-11' } as const;
/** Ícono de habilidad; sin ícono (sin conexión a Data Dragon) muestra la letra en vez de una imagen de reemplazo. */
function AbilityIcon({
  a,
  k,
  size,
}: {
  a: Ability | undefined;
  k: string;
  size: keyof typeof ABILITY_PX;
}) {
  const name = a ? abilityTip(a) : `Habilidad ${k}`;
  return a?.icon ? (
    <GameIcon src={a.icon} name={name} size={size} />
  ) : (
    <span
      className={`${ABILITY_PX[size]} grid shrink-0 place-items-center rounded-md border border-line bg-bg text-sm font-bold text-dim`}
      title={name}
      role="img"
      aria-label={name}
    >
      {k}
    </span>
  );
}

/** Fila P Q W E R con íconos y tooltip (nombre, enfriamiento, costo y descripción). Sin datos: letras. */
export function AbilityStrip({ abilities }: { abilities: ReadonlyArray<Ability> }) {
  const keys = ['P', 'Q', 'W', 'E', 'R'] as const;
  return (
    <div className="flex items-center gap-2" data-testid="ability-strip">
      {keys.map((k) => {
        const a = abilities.find((x) => x.key === k);
        return (
          <span
            key={k}
            className="relative inline-block"
            title={a ? abilityTip(a) : `Habilidad ${k}`}
          >
            <AbilityIcon a={a} k={k} size="md" />
            <span className="absolute -bottom-1 -right-1 grid size-4 place-items-center rounded bg-bg text-[10px] font-bold ring-1 ring-line">
              {k}
            </span>
          </span>
        );
      })}
    </div>
  );
}

/** Dos hechizos de invocador grandes con su win rate y partidas. */
export function SpellPair({
  ids,
  spells,
  winrate,
  games,
}: {
  ids: ReadonlyArray<number>;
  spells: ReadonlyMap<number, SummonerSpell>;
  winrate?: number | undefined;
  games?: number | undefined;
}) {
  return (
    <div className="flex items-center gap-3" data-testid="spell-pair">
      <div className="flex gap-2">
        {ids.map((id) => {
          const s = spells.get(id);
          return <GameIcon key={id} src={s?.icon} name={spellTip(s, id)} size="xl" />;
        })}
      </div>
      {winrate !== undefined && (
        <div className="num flex flex-col leading-tight">
          <WinRateCell value={winrate} />
          {games !== undefined && (
            <span className="text-xs text-dim">
              {count(games, 'partida', 'partidas', num(games))}
            </span>
          )}
        </div>
      )}
    </div>
  );
}

type SkillKey = 'Q' | 'W' | 'E' | 'R';

/** «Prioridad»: Q → W → E con el ícono de cada habilidad, y debajo el win rate y las partidas. */
export function SkillPriorityIcons({
  order,
  abilities,
  winrate,
  games,
}: {
  order: ReadonlyArray<SkillKey>;
  abilities: ReadonlyArray<Ability>;
  winrate?: number | undefined;
  games?: number | undefined;
}) {
  return (
    <div className="flex flex-col items-start gap-1.5" data-testid="skill-priority">
      <ol className="flex items-center gap-2" aria-label="Prioridad de habilidades">
        {order.map((k, i) => {
          const a = abilities.find((x) => x.key === k);
          return (
            <li key={k} className="flex items-center gap-2">
              <span className="relative inline-block" title={a ? abilityTip(a) : `Habilidad ${k}`}>
                <AbilityIcon a={a} k={k} size="lg" />
                <span className="absolute -bottom-1 -right-1 grid size-4 place-items-center rounded bg-bg text-[10px] font-bold ring-1 ring-line">
                  {k}
                </span>
              </span>
              {i < order.length - 1 && (
                <span className="text-dim" aria-hidden>
                  →
                </span>
              )}
            </li>
          );
        })}
      </ol>
      {winrate !== undefined && (
        <div className="num leading-tight">
          <WinRateCell value={winrate} />
          {games !== undefined && (
            <div className="text-xs text-dim">
              {count(games, 'partida', 'partidas', num(games))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/**
 * «Orden de subida»: grilla de 18 niveles con el ícono y el nombre de cada habilidad a la izquierda y el nivel dentro de la celda marcada.
 * La meta guarda la prioridad, no cada nivel: el orden se deriva de ella (R en 6/11/16) y se aclara abajo.
 */
export function SkillPathGrid({
  priority,
  abilities,
  real = null,
  fromStandard = false,
}: {
  priority: ReadonlyArray<'Q' | 'W' | 'E'>;
  abilities: ReadonlyArray<Ability>;
  /** Camino real de la meta (letra por nivel); si falta, se deriva de la prioridad. */
  real?: ReadonlyArray<{ level: number; letter: string }> | null;
  /** El camino viene de Estándar porque High elo no tiene muestra. */
  fromStandard?: boolean;
}) {
  const realLevels =
    real && real.length >= 3
      ? Array.from({ length: 18 }, (_, i) => real.find((s) => s.level === i + 1)?.letter ?? '')
      : null;
  const levels = realLevels ?? deriveSkillLevels(priority);
  const rows = ['Q', 'W', 'E', 'R'] as const;
  return (
    <div className="flex flex-col gap-2" data-testid="skill-path">
      <div className="overflow-x-auto">
        <div className="flex min-w-max flex-col gap-1.5">
          {rows.map((k) => {
            const a = abilities.find((x) => x.key === k);
            return (
              <div key={k} className="flex items-center gap-2">
                <span
                  className="flex w-44 shrink-0 items-center gap-2"
                  title={a ? abilityTip(a) : `Habilidad ${k}`}
                >
                  <AbilityIcon a={a} k={k} size="sm" />
                  <span className="truncate text-xs text-dim">
                    <b className="text-ink">{k}</b> {a?.name ?? ''}
                  </span>
                </span>
                <div className="flex gap-1">
                  {levels.map((l, i) => (
                    <span
                      key={i}
                      className={`num grid size-6 place-items-center rounded text-[11px] ${
                        l === k ? 'bg-ally/80 font-bold text-white' : 'bg-panel2 text-transparent'
                      }`}
                    >
                      {l === k ? i + 1 : '·'}
                    </span>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      </div>
      <p className="text-xs text-dim" data-testid="skill-path-note">
        {realLevels
          ? `${fromStandard ? 'Orden de Esmeralda+ (en Master+ todavía no hay muestra). ' : ''}Camino más común de la meta, nivel por nivel${real!.length < 18 ? ` (hasta el nivel ${real!.length}: después no hay muestra)` : ''}.`
          : 'Orden derivado de la prioridad de la meta (R en 6, 11 y 16): todavía no hay muestra del orden real.'}
      </p>
    </div>
  );
}

export interface ItemOpt {
  itemId: number;
  winrate: number | null;
  games: number;
  reliable?: boolean;
  /** Proporción de uso (0–1): lo único que se muestra en Arena y aumentos. */
  share?: number;
}

/** Columna de opciones de ítems: cada una con ícono, win rate y partidas (con * si la muestra es chica). */
export function ItemColumn({
  title,
  options,
  items,
  hint,
  usageOnly = false,
}: {
  title: string;
  options: ReadonlyArray<ItemOpt>;
  items: ReadonlyMap<number, ItemLite>;
  hint?: string;
  /** Arena: solo el % de uso, nunca el win rate. */
  usageOnly?: boolean;
}) {
  return (
    <div className="flex min-w-0 flex-col gap-2.5" data-testid="item-column">
      <h4 className="border-l-[3px] border-accent pl-2 text-xs font-semibold uppercase tracking-[0.12em]">
        {title}
      </h4>
      {options.length === 0 ? (
        <p className="text-xs text-dim">{hint ?? 'Sin muestra suficiente.'}</p>
      ) : (
        options.slice(0, 3).map((o) => (
          <div key={o.itemId} className="flex items-center gap-2.5">
            <ItemIcon id={o.itemId} items={items} size="lg" />
            <div className="num flex flex-col leading-tight">
              {usageOnly ? (
                <span className="text-sm font-semibold">
                  {o.share === undefined ? '—' : `${pct(o.share)} de uso`}
                </span>
              ) : (
                <span
                  className={`text-sm font-semibold ${o.winrate === null ? '' : TEXT[wrTone(o.winrate)]}`}
                >
                  {o.winrate === null ? '—' : pct(o.winrate)}
                </span>
              )}
              <span
                className="text-xs text-dim"
                data-tip={o.reliable === false ? 'Muestra chica: dato preliminar' : undefined}
              >
                {usageOnly ? '' : count(o.games, 'partida', 'partidas', num(o.games))}
                {!usageOnly && o.reliable === false ? '*' : ''}
              </span>
            </div>
          </div>
        ))
      )}
    </div>
  );
}

/** Una imagen de un campeón con nombre debajo (tarjeta de enfrentamiento). */
export function MatchupCard({
  icon,
  name,
  winrate,
  games,
  reliable = true,
}: {
  icon: string | undefined;
  name: string;
  winrate: number;
  games: number;
  reliable?: boolean;
}) {
  return (
    <div
      className="flex w-28 flex-col items-center gap-1 rounded-lg border border-line bg-panel2 p-2.5 text-center"
      data-testid="matchup-card"
    >
      <GameImage src={icon} alt={name} className="size-12 rounded-lg border border-line" />
      <span className="w-full truncate text-sm font-semibold" title={name}>
        {name}
      </span>
      <WinRateCell value={winrate} />
      <span
        className="num text-xs text-dim"
        data-tip={reliable ? undefined : 'Muestra chica: dato preliminar'}
      >
        {count(games, 'partida', 'partidas', num(games))}
        {reliable ? '' : '*'}
      </span>
    </div>
  );
}
