import type { ReactNode } from 'react';
import { Chip } from './Chip';
import { StatValue } from './StatRow';
import { wrTone, type Tone } from './tone';
import { GameIcon } from './GameIcon';

export type Side = 'ally' | 'enemy';

const ROW_BORDER: Record<Side | 'me', string> = {
  ally: 'border-ally/40 bg-ally/10',
  enemy: 'border-bad/40 bg-bad/10',
  me: 'border-accent/60 bg-accent/10',
};

/** Fila de jugador del champ select: rol · campeón · hechizos · nombre y estado · datos a la derecha. Aliados en azul, rivales en rojo, yo en dorado. */
export function PlayerRow({
  side,
  me = false,
  role,
  champion,
  spells,
  name,
  status,
  right,
}: {
  side: Side;
  me?: boolean;
  role?: ReactNode;
  champion: ReactNode;
  spells?: ReactNode;
  name: ReactNode;
  status?: ReactNode;
  right?: ReactNode;
}) {
  return (
    <div
      className={`flex items-center gap-2.5 rounded-md border px-2 py-1.5 ${ROW_BORDER[me ? 'me' : side]}`}
      data-testid="player-row"
      data-side={side}
      data-me={me || undefined}
    >
      {role && <span className="grid size-6 shrink-0 place-items-center text-dim">{role}</span>}
      {champion}
      {spells}
      <div className="flex min-w-0 flex-1 flex-col leading-tight">
        <span className={`truncate text-sm font-semibold ${me ? 'text-accent' : 'text-ink'}`}>
          {name}
        </span>
        {status && <span className="truncate text-[11px] text-dim">{status}</span>}
      </div>
      {right}
    </div>
  );
}

/**
 * Tarjeta de jugador de la partida en vivo: campeón + hechizos (clickeables si el padre lo arma así), nombre, rango, estadísticas con ese
 * campeón, rol principal, etiquetas y botón «Cara a cara».
 */
export function PlayerCard({
  side,
  me = false,
  champion,
  spells,
  name,
  rank,
  stats,
  role,
  chips,
  onHeadToHead,
}: {
  side: Side;
  me?: boolean;
  champion: ReactNode;
  spells?: ReactNode;
  name: ReactNode;
  /** «Platino 4 · 83 PL» y debajo «50 % · 723 partidas». */
  rank?: { label: string; winrate?: number; games?: number } | undefined;
  /** «Con este campeón»: WR, partidas, KDA. */
  stats?: { winrate?: number; games: number; kda?: string } | undefined;
  /** «Top principal · 68 % de las partidas». */
  role?: { label: string; share: number } | undefined;
  chips?: ReadonlyArray<{ label: string; tone: Tone }>;
  onHeadToHead?: () => void;
}) {
  return (
    <article
      className={`flex min-w-0 flex-col gap-2 rounded-lg border p-2.5 ${ROW_BORDER[me ? 'me' : side]}`}
      data-testid="player-card"
      data-side={side}
      data-me={me || undefined}
    >
      <header className="flex items-center gap-2">
        {champion}
        <div className="flex min-w-0 flex-1 flex-col leading-tight">
          <span className={`truncate text-sm font-semibold ${me ? 'text-accent' : 'text-ink'}`}>
            {name}
          </span>
          {rank && <span className="truncate text-[11px] text-dim">{rank.label}</span>}
        </div>
        {spells}
      </header>
      {rank && (rank.winrate !== undefined || rank.games !== undefined) && (
        <div className="flex items-center justify-between rounded bg-bg/40 px-2 py-1 text-[11px] text-dim">
          <span>En la clasificatoria</span>
          <StatValue
            value={rank.winrate !== undefined ? `${Math.round(rank.winrate * 100)} %` : '—'}
            tone={rank.winrate !== undefined ? wrTone(rank.winrate) : 'neutral'}
            {...(rank.games !== undefined ? { games: rank.games } : {})}
          />
        </div>
      )}
      {stats && (
        <div className="flex items-center justify-between rounded bg-bg/40 px-2 py-1 text-[11px] text-dim">
          <span>Con este campeón{stats.kda ? ` · KDA ${stats.kda}` : ''}</span>
          <StatValue
            value={stats.winrate !== undefined ? `${Math.round(stats.winrate * 100)} %` : '—'}
            tone={stats.winrate !== undefined ? wrTone(stats.winrate) : 'neutral'}
            games={stats.games}
          />
        </div>
      )}
      {role && (
        <div className="flex items-center justify-between text-[11px] text-dim">
          <span>{role.label}</span>
          <span className="num">{Math.round(role.share * 100)} % de las partidas</span>
        </div>
      )}
      {chips && chips.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {chips.map((c) => (
            <Chip key={c.label} tone={c.tone}>
              {c.label}
            </Chip>
          ))}
        </div>
      )}
      {onHeadToHead && (
        <button
          type="button"
          onClick={onHeadToHead}
          className={`mt-auto rounded-md py-1 text-xs font-semibold text-white ${side === 'ally' ? 'bg-ally' : 'bg-bad'}`}
          data-testid="head-to-head"
        >
          Cara a cara
        </button>
      )}
    </article>
  );
}

/** Hechizo de invocador chico (para las filas y tarjetas). */
export function SpellIcon({ src, name }: { src: string | null | undefined; name: string }) {
  return <GameIcon src={src} name={name} size="sm" />;
}
