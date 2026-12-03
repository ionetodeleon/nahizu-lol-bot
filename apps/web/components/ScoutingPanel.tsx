'use client';

import {
  lobbyInsights,
  rankLabel,
  winrateOf,
  type ScoutedPlayer,
  type ScoutTag,
} from '@lolcoach/shared';
import type { DdragonMaps } from '@/lib/useDdragon';
import { GameImage } from '@/components/ui/GameImage';

/** Rojo = amenaza (un rival en racha o smurf), verde = ventaja (primera vez, racha de derrotas), dorado = OTP (dato a tener en cuenta). */
const TAG_STYLE: Record<ScoutTag['id'], string> = {
  otp: 'border-accent/50 bg-accent/10 text-accent',
  first_time: 'border-ok/40 bg-ok/10 text-ok',
  win_streak: 'border-bad/40 bg-bad/10 text-bad',
  loss_streak: 'border-ok/40 bg-ok/10 text-ok',
  smurf: 'border-bad/40 bg-bad/10 text-bad',
};

function Row({ p, maps }: { p: ScoutedPlayer; maps: DdragonMaps }) {
  const champion = p.championId !== null ? maps.champions.get(p.championId) : undefined;
  const wr = p.rank ? winrateOf(p.rank) : null;
  return (
    <li
      className="flex flex-col gap-1.5 border-t border-line py-2.5 first:border-t-0"
      data-testid="scout-row"
    >
      <div className="flex items-center gap-2.5">
        {champion ? (
          <GameImage
            src={champion.icon}
            alt={champion.name}
            className="size-8 rounded-md border border-line"
          />
        ) : (
          <div className="size-8 rounded-md border border-dashed border-line" aria-hidden />
        )}
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-semibold">{p.name}</div>
          <div className="num truncate text-xs text-dim">
            {p.rank ? (
              <>
                {rankLabel(p.rank)}
                {wr !== null ? ` · ${Math.round(wr * 100)}% (${p.rank.wins + p.rank.losses})` : ''}
              </>
            ) : p.status === 'pending' ? (
              'Consultando…'
            ) : (
              'Sin rango'
            )}
            {p.mastery ? ` · M${p.mastery.level} ${Math.round(p.mastery.points / 1000)}k` : ''}
          </div>
        </div>
      </div>
      {(p.tags.length > 0 || p.error || p.status === 'partial') && (
        <div className="flex flex-wrap items-center gap-1.5">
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
            <span className="text-xs text-dim">Buscando partidas…</span>
          )}
          {p.error && <span className="text-xs text-dim">{p.error}</span>}
        </div>
      )}
    </li>
  );
}

/** Scouting de rivales: solo nombres visibles y datos públicos de la API de Riot. Va dentro del panel lateral plegable. */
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
        Para ver rango, maestría y etiquetas de los rivales hace falta una key de Riot
        (Configuración).
      </p>
    );
  if (players.length === 0)
    return <p className="text-sm text-dim">Sin jugadores con nombre visible todavía.</p>;
  const insights = lobbyInsights(players);
  const enemies = players.filter((p) => p.side !== 'ally');
  const allies = players.filter((p) => p.side === 'ally');
  return (
    <div className="flex flex-col gap-4">
      {insights.length > 0 && (
        <section aria-label="Lo que conviene saber" data-testid="insights">
          <h4 className="mb-1.5 text-xs font-semibold uppercase tracking-[0.14em] text-dim">
            Lo que conviene saber
          </h4>
          <ul className="flex flex-col gap-1.5 text-sm">
            {insights.map((i) => (
              <li key={`${i.player}-${i.kind}`} className="flex gap-2" data-testid="insight">
                <span
                  aria-hidden="true"
                  className={
                    i.tone === 'good' ? 'text-ok' : i.tone === 'watch' ? 'text-accent' : 'text-dim'
                  }
                >
                  ●
                </span>
                <span>{i.text}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
      <ul data-testid="scouting">
        {enemies.map((p) => (
          <Row key={p.name} p={p} maps={maps} />
        ))}
      </ul>
      {allies.length > 0 && (
        <details>
          <summary className="cursor-pointer text-xs font-semibold uppercase tracking-[0.14em] text-dim">
            Tu equipo ({allies.length})
          </summary>
          <ul data-testid="scouting-allies">
            {allies.map((p) => (
              <Row key={p.name} p={p} maps={maps} />
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}
