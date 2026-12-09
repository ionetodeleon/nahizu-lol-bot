import type { ReactNode } from 'react';
import { BG, TEXT, wrTone, type Tone } from './tone';
import { num, pct } from '@/lib/format';
import { count } from '@lolcoach/shared';

/** «52 % de victorias» arriba y «1.234 partidas» abajo, más chico y gris. El valor toma el color del dato. */
export function StatValue({
  value,
  tone = 'neutral',
  games,
}: {
  value: string;
  tone?: Tone;
  games?: number;
}) {
  return (
    <div className="num flex flex-col items-end leading-tight">
      <span className={`text-sm font-semibold ${TEXT[tone]}`}>{value}</span>
      {games !== undefined && (
        <span className="text-[11px] text-dim">
          {count(games, 'partida', 'partidas', num(games))}
        </span>
      )}
    </div>
  );
}

/** Fila de estadística con barra de progreso debajo (winrate, ban rate, pick rate). */
export function StatRow({
  icon,
  label,
  ratio,
  value,
  tone,
  games,
  highlight = false,
}: {
  icon?: ReactNode;
  label: ReactNode;
  /** 0–1: largo de la barra. */
  ratio: number;
  value: string;
  tone?: Tone;
  games?: number;
  highlight?: boolean;
}) {
  const t = tone ?? 'neutral';
  return (
    <div
      className={`flex items-center gap-2.5 rounded-md px-2 py-1.5 ${highlight ? 'bg-bad/10' : 'bg-panel2/60'}`}
      data-testid="stat-row"
    >
      {icon}
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <span className="truncate text-sm font-medium text-ink">{label}</span>
        <div className="h-1 overflow-hidden rounded-full bg-line" aria-hidden>
          <div
            className={`h-full rounded-full ${BG[t]}`}
            style={{ width: `${Math.max(2, Math.min(100, ratio * 100))}%` }}
          />
        </div>
      </div>
      <StatValue value={value} tone={t} {...(games !== undefined ? { games } : {})} />
    </div>
  );
}

/** Atajo: fila de winrate (el tono sale del propio valor). */
export function WinrateRow(props: {
  icon?: ReactNode;
  label: ReactNode;
  winrate: number;
  games?: number;
  highlight?: boolean;
}) {
  return (
    <StatRow
      {...(props.icon ? { icon: props.icon } : {})}
      label={props.label}
      ratio={props.winrate}
      value={pct(props.winrate)}
      tone={wrTone(props.winrate)}
      {...(props.games !== undefined ? { games: props.games } : {})}
      {...(props.highlight ? { highlight: true } : {})}
    />
  );
}
