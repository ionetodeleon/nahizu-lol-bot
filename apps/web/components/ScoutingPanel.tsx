'use client';

import { rankLabel, winrateOf, type ScoutedPlayer, type ScoutTag } from '@lolcoach/shared';
import type { DdragonMaps } from '@/lib/useDdragon';

const TAG_STYLE: Record<ScoutTag['id'], string> = {
  otp: 'border-accent/60 bg-accent/10 text-accent',
  first_time: 'border-ok/50 bg-ok/10 text-ok',
  win_streak: 'border-bad/50 bg-bad/10 text-bad', // un rival en racha es una amenaza
  loss_streak: 'border-ok/50 bg-ok/10 text-ok',
  smurf: 'border-bad/50 bg-bad/10 text-bad',
};

const STATUS_TEXT: Record<ScoutedPlayer['status'], string> = {
  pending: 'Consultando…',
  partial: 'Buscando partidas recientes…',
  done: '',
  error: '',
};

function Row({ p, maps }: { p: ScoutedPlayer; maps: DdragonMaps }) {
  const champion = p.championId !== null ? maps.champions.get(p.championId) : undefined;
  const wr = p.rank ? winrateOf(p.rank) : null;
  return (
    <li
      className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-line py-2 first:border-t-0"
      data-testid="scout-row"
    >
      <div className="flex w-56 items-center gap-2">
        {champion ? (
          <img
            src={champion.icon}
            alt={champion.name}
            className="size-9 rounded-lg border border-line"
          />
        ) : (
          <div className="size-9 rounded-lg border border-dashed border-line" aria-hidden />
        )}
        <div className="min-w-0">
          <div className="truncate font-semibold">{p.name}</div>
          <div className="text-xs text-dim">{p.championName}</div>
        </div>
      </div>
      <div className="w-52 text-sm">
        {p.rank ? (
          <>
            <span className="font-semibold">{rankLabel(p.rank)}</span>
            <span className="ml-2 text-dim">
              {wr !== null ? `${Math.round(wr * 100)}%` : ''} ({p.rank.wins + p.rank.losses})
            </span>
          </>
        ) : p.status === 'pending' ? (
          <span className="text-dim">{STATUS_TEXT.pending}</span>
        ) : (
          <span className="text-dim">Sin rango</span>
        )}
      </div>
      <div className="w-44 text-sm text-dim">
        {p.mastery ? `Maestría ${p.mastery.level} · ${Math.round(p.mastery.points / 1000)}k` : ''}
        {p.recent ? ` · ${p.recent.wins}/${p.recent.games} últimas` : ''}
      </div>
      <div className="flex flex-1 flex-wrap items-center gap-1.5">
        {p.tags.map((t) => (
          <span
            key={t.id}
            title={t.detail}
            className={`rounded-full border px-2 py-0.5 text-xs font-semibold ${TAG_STYLE[t.id]}`}
            data-testid="scout-tag"
          >
            {t.label}
          </span>
        ))}
        {p.status === 'partial' && !p.error && (
          <span className="text-xs text-dim">{STATUS_TEXT.partial}</span>
        )}
        {p.error && <span className="text-xs text-dim">{p.error}</span>}
      </div>
    </li>
  );
}

/** Panel plegable de scouting: solo rivales con nombre visible y datos públicos de la API de Riot. */
export function ScoutingPanel({
  players,
  maps,
  riotState,
}: {
  players: ScoutedPlayer[];
  maps: DdragonMaps;
  riotState: string | undefined;
}) {
  if (riotState === 'disabled')
    return (
      <p className="text-sm text-dim" data-testid="scout-disabled">
        Para ver rango, maestría y etiquetas de los rivales hace falta una key de Riot (
        <code>RIOT_API_KEY</code>).
      </p>
    );
  if (players.length === 0) return null;
  return (
    <details open className="rounded-2xl border border-line bg-panel p-4" data-testid="scouting">
      <summary className="cursor-pointer text-sm font-semibold uppercase tracking-wide text-dim">
        Scouting de rivales
      </summary>
      <ul className="mt-2">
        {players.map((p) => (
          <Row key={p.name} p={p} maps={maps} />
        ))}
      </ul>
    </details>
  );
}
