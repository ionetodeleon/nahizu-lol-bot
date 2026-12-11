'use client';

import type { MatchPlayer } from '@lolcoach/shared';
import { count } from '@lolcoach/shared';
import { num, championName } from '@/lib/format';
import type { DdragonMaps } from '@/lib/useDdragon';
import { ChampionAvatar } from '@/components/ui/kit/ChampionAvatar';
import { ItemIcon } from '@/components/ui/kit/BuildParts';

/**
 * Los 10 jugadores de una partida terminada, en dos columnas (tu equipo y el rival), con retrato, KDA, ítems, daño y CS.
 * Son partidas ya jugadas; en la selección de campeones los rivales siguen siendo «Rival 1…5».
 */
export function MatchPlayers({
  players,
  maps,
  testId = 'match-players',
}: {
  players: readonly MatchPlayer[];
  maps: DdragonMaps;
  testId?: string;
}) {
  const mineTeam = players.find((p) => p.me)?.teamId ?? players[0]?.teamId ?? 100;
  const maxDamage = Math.max(1, ...players.map((p) => p.damage));
  const side = (teamId: number, label: string) => {
    const list = players.filter((p) =>
      teamId === mineTeam ? p.teamId === mineTeam : p.teamId !== mineTeam,
    );
    const won = list[0]?.win;
    return (
      <div
        className={`flex min-w-0 flex-col gap-1 rounded-xl border p-2 ${
          won ? 'border-ally/40 bg-ally/5' : 'border-bad/40 bg-bad/5'
        }`}
        data-testid={`${testId}-team`}
      >
        <h4 className="px-1 text-xs font-semibold uppercase tracking-[0.12em]">
          <span className={won ? 'text-ally' : 'text-bad'}>{won ? 'Victoria' : 'Derrota'}</span>{' '}
          <span className="text-dim">· {label}</span>
        </h4>
        <ul className="flex flex-col gap-1">
          {list.map((p, i) => {
            const champ = maps.champions.get(p.championId);
            return (
              <li
                key={`${p.name}-${i}`}
                className={`flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg px-1.5 py-1 ${
                  p.me ? 'bg-accent/10 ring-1 ring-accent/40' : ''
                }`}
                data-testid="match-player"
              >
                <ChampionAvatar
                  src={champ?.icon}
                  name={championName(maps, p.championId)}
                  size="md"
                  corner={
                    p.level > 0 ? (
                      <span className="num rounded bg-bg px-1 text-[10px] font-bold ring-1 ring-line">
                        {p.level}
                      </span>
                    ) : undefined
                  }
                />
                <span
                  className={`min-w-0 flex-1 basis-24 truncate text-sm ${p.me ? 'font-bold' : ''}`}
                  title={p.name}
                >
                  {p.name}
                </span>
                <span className="num w-20 text-sm" title="Asesinatos / Muertes / Asistencias">
                  {p.kills}/{p.deaths}/{p.assists}
                </span>
                <span className="flex gap-0.5">
                  {p.items.slice(0, 7).map((id, k) => (
                    <ItemIcon key={`${id}-${k}`} id={id} items={maps.items} size="sm" />
                  ))}
                </span>
                <span className="num w-24 text-xs text-dim" title="Daño a campeones">
                  <span className="block h-1 overflow-hidden rounded-full bg-line">
                    <span
                      className="block h-full bg-accent"
                      style={{ width: `${Math.round((p.damage / maxDamage) * 100)}%` }}
                    />
                  </span>
                  {num(p.damage)} daño
                </span>
                <span className="num w-14 text-right text-xs text-dim">
                  {count(p.cs, 'súbdito', 'súbditos')}
                </span>
              </li>
            );
          })}
        </ul>
      </div>
    );
  };
  return (
    <div className="grid gap-3 lg:grid-cols-2" data-testid={testId}>
      {side(mineTeam, 'Tu equipo')}
      {side(-1, 'Equipo rival')}
    </div>
  );
}
