'use client';

import { count, rankLabel, winrateOf, type LivePlayer, type ScoutedPlayer } from '@lolcoach/shared';
import type { DdragonMaps } from '@/lib/useDdragon';
import { useMatchupsVs } from '@/lib/useExplorer';
import { POSITION_LABEL, pct } from '@/lib/format';
import { Panel } from '@/components/ui/kit/Panel';
import { GameImage } from '@/components/ui/GameImage';
import { TEXT, wrTone } from '@/components/ui/kit/tone';

/**
 * Una tarjeta por rival: quién es (si el juego muestra su nombre), su rango y win rate (scouting) y cómo le va a MI campeón contra el suyo (meta guardada).
 * Si la meta no tiene el enfrentamiento lo dice; con pocas partidas avisa que la muestra es chica.
 */
export function FaceToFace({
  me,
  enemies,
  scouting,
  maps,
  profile = 'standard',
}: {
  me: LivePlayer | undefined;
  enemies: LivePlayer[];
  scouting: ScoutedPlayer[];
  maps: DdragonMaps;
  profile?: string;
}) {
  const ids = enemies.map((e) => e.championId).filter((x): x is number => x !== null && x > 0);
  const role = me?.position ? me.position.toUpperCase() : '';
  const vs = useMatchupsVs(
    me?.championId && role ? { championId: me.championId, role } : null,
    ids,
    profile,
  );
  if (enemies.length === 0) return null;
  const myName = me?.championName ?? 'tu campeón';
  return (
    <Panel title="Rivales cara a cara" testId="face-players">
      <ul className="flex flex-col gap-2">
        {enemies.map((e, i) => {
          const champ = e.championId !== null ? maps.champions.get(e.championId) : undefined;
          const sc = scouting.find((s) => s.side !== 'ally' && s.name === e.name);
          const wr = sc?.rank ? winrateOf(sc.rank) : null;
          const row = vs?.rows.find((r) => r.opponentId === e.championId);
          return (
            <li
              key={`${e.name}-${i}`}
              className="rounded-lg border border-line bg-panel2 p-2"
              data-testid="face-player"
            >
              <div className="flex items-center gap-2.5">
                <GameImage
                  src={champ?.icon}
                  alt={champ?.name ?? e.championName}
                  className="size-9 rounded-md border border-line"
                />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-semibold">
                    {e.name || `Rival ${i + 1}`}
                    <span className="ml-1.5 text-xs font-normal text-dim">
                      {champ?.name ?? e.championName}
                      {e.position ? ` · ${POSITION_LABEL[e.position.toLowerCase()] ?? ''}` : ''}
                    </span>
                  </div>
                  <div className="num truncate text-xs text-dim" data-testid="face-rank">
                    {sc?.rank
                      ? `${rankLabel(sc.rank)}${wr !== null ? ` · ${pct(wr, 0)} de victorias (${sc.rank.wins + sc.rank.losses})` : ''}`
                      : sc?.status === 'pending'
                        ? 'Consultando rango…'
                        : 'Rango no disponible'}
                  </div>
                </div>
              </div>
              <div className="num mt-1.5 text-xs" data-testid="face-vs">
                {vs === undefined ? (
                  <span className="text-dim">Buscando en la meta…</span>
                ) : !row || row.games === 0 ? (
                  <span className="text-dim">
                    Sin datos de {myName} contra {champ?.name ?? e.championName} en la meta.
                  </span>
                ) : (
                  <>
                    <span className="text-dim">
                      {myName} contra {champ?.name ?? e.championName}:{' '}
                    </span>
                    <span className={`font-semibold ${TEXT[wrTone(row.winrate)]}`}>
                      {pct(row.winrate, 0)}
                    </span>
                    <span className="text-dim"> · {count(row.games, 'partida', 'partidas')}</span>
                    {!row.reliable && (
                      <span className="ml-1.5 rounded border border-accent/40 px-1.5 text-[10px] font-semibold uppercase text-accent">
                        muestra chica
                      </span>
                    )}
                  </>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </Panel>
  );
}
