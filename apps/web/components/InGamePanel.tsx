'use client';

import {
  augmentProfileForMode,
  gameModeLabel,
  supportsRecommendations,
  unsupportedReason,
  type HistoryEntry,
  type ItemRecommendation,
  type LiveSnapshot,
  type MatchupSheet,
  type ThreatProfile,
} from '@lolcoach/shared';
import { useEffect, useRef } from 'react';
import type { DdragonMaps } from '@/lib/useDdragon';
import { JungleRouteCard } from './JungleRouteCard';
import { AugmentsCard } from './hud/AugmentsCard';
import { MatchupCard } from './MatchupCard';
import { usePower } from '@/lib/usePower';
import { useVoiceAnnouncements } from '@/lib/useVoiceAnnouncements';
import { useDuo } from '@/lib/useDuo';
import { DuoCard } from './hud/DuoCard';
import { PeaksTimeline, PowerCard } from './hud/PowerCard';
import { VoiceCommands } from './hud/VoiceCommands';
import { ObjectivesStrip } from './hud/ObjectivesStrip';
import { useChime } from '@/lib/useChime';
import { BuildPath } from './hud/BuildPath';
import { EnemyRow } from './hud/EnemyRow';
import { NextItemHero } from './hud/NextItemHero';

/**
 * HUD de partida (pensado para 1920×1080 en el segundo monitor, sin scroll):
 * el próximo ítem es el protagonista; al lado el resto de la build; al pie el equipo enemigo.
 */
export function InGamePanel({
  snapshot,
  maps,
  recommendation,
  threat,
  matchup,
  history,
  sttAvailable,
  powerWindows = false,
  soundOn,
  onRecalculate,
}: {
  snapshot: LiveSnapshot | null;
  maps: DdragonMaps;
  recommendation: ItemRecommendation | null;
  threat: ThreatProfile | null;
  /** Ficha del matchup: se muestra compacta durante los primeros 10 minutos. */
  matchup?: MatchupSheet | null;
  /** Cambios de recomendación (para decir el motivo en voz alta). */
  history?: readonly HistoryEntry[];
  /** Hay IA para pasar la voz a texto (Whisper). */
  sttAvailable?: boolean;
  /** Ventanas y picos de poder (experimental, apagado por defecto: ver Configuración). */
  powerWindows?: boolean;
  soundOn: boolean;
  onRecalculate?: (() => void) | undefined;
}) {
  const chime = useChime();
  const power = usePower(snapshot, maps, powerWindows);
  const duo = useDuo();
  const winState = power.window?.state ?? null;
  const setWin = duo.setWindow;
  useEffect(() => setWin(winState), [winState, setWin]);
  useVoiceAnnouncements({ recommendation, history: history ?? [], window: power.window, maps });
  // Aviso sonoro (si está activado) solo cuando CAMBIA el ítem recomendado, no con cada actualización.
  const lastKey = useRef<string | null>(null);
  const key = recommendation ? `${recommendation.stage}:${recommendation.nextItemId}` : null;
  useEffect(() => {
    if (key && lastKey.current !== null && lastKey.current !== key && soundOn) chime();
    lastKey.current = key;
  }, [key, soundOn, chime]);

  if (!snapshot) return <p className="p-8 text-lg text-dim">Cargando datos de la partida…</p>;
  const supported = supportsRecommendations(snapshot.gameMode, snapshot.mapNumber);
  const me = snapshot.players.find((p) => p.isActive);
  // Arena / ARAM Caos: la tarjeta de aumentos es alta, así que el HUD de esos modos puede desplazarse en vez de apretar el resto.
  const withAugments = augmentProfileForMode(snapshot.gameMode) !== null;
  const enemies = snapshot.players.filter((p) => me && p.team !== me.team);

  if (!supported)
    return (
      <div className="flex flex-col gap-3 p-8">
        <span
          className="w-fit rounded-full border border-line px-3 py-1 text-sm text-dim"
          data-testid="game-mode"
        >
          {gameModeLabel(snapshot.gameMode)}
        </span>
        <p className="max-w-2xl text-xl text-dim" data-testid="unsupported">
          {unsupportedReason(snapshot.gameMode)}
        </p>
      </div>
    );

  return (
    <div
      className={`flex flex-1 flex-col gap-4 p-3 sm:p-6 lg:min-h-0 lg:overflow-y-auto`}
      data-testid="hud"
    >
      {/* En el celular el próximo ítem va arriba a todo ancho y el resto se apila debajo; en pantalla grande se mantiene el orden de siempre. */}
      <div className="order-2 flex shrink-0 flex-col gap-4 lg:order-none">
        <DuoCard />
        {powerWindows && <PowerCard window={power.window} />}
        <ObjectivesStrip snapshot={snapshot} />
        {powerWindows && (
          <PeaksTimeline events={power.events} fresh={power.fresh} teamPeak={power.teamPeak} />
        )}
        <AugmentsCard
          gameMode={snapshot.gameMode}
          championId={me?.championId ?? null}
          maps={maps}
          snapshot={snapshot}
        />
        {snapshot.gameTime < 600 && <MatchupCard sheet={matchup ?? null} compact />}
        {me?.position === 'jungle' && snapshot.gameTime < 150 && (
          <JungleRouteCard
            championId={me.championId}
            side={me.team === 'ORDER' ? 'blue' : 'red'}
            active
            compact
          />
        )}
      </div>
      <div
        className={`order-1 grid shrink-0 grow grid-cols-1 gap-4 lg:order-none lg:grid-cols-[minmax(0,1fr)_28rem] ${withAugments ? 'lg:min-h-[30rem]' : 'lg:min-h-[24rem]'}`}
      >
        {recommendation ? (
          // La `key` reinicia la animación sutil cuando cambia lo recomendado.
          <div
            key={`${recommendation.stage}-${recommendation.nextItemId}`}
            className="swap-in h-full lg:min-h-0"
          >
            <NextItemHero
              rec={recommendation}
              snapshot={snapshot}
              maps={maps}
              onRecalculate={onRecalculate}
            />
          </div>
        ) : (
          <p className="text-lg text-dim">Calculando la recomendación…</p>
        )}
        <div className="flex flex-col gap-4 lg:min-h-0">
          {recommendation && <BuildPath rec={recommendation} snapshot={snapshot} maps={maps} />}
        </div>
      </div>
      <div className="order-3 flex shrink-0 flex-col gap-4 lg:order-none">
        <VoiceCommands snapshot={snapshot} maps={maps} sttAvailable={sttAvailable ?? false} />
        <EnemyRow enemies={enemies} threat={threat} maps={maps} />
      </div>
    </div>
  );
}
