'use client';

import {
  augmentProfileForMode,
  gameModeLabel,
  supportsRecommendations,
  unsupportedReason,
  type HistoryEntry,
  type ItemRecommendation,
  type LiveSnapshot,
  type ScoutedPlayer,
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
import { useCallouts } from '@/lib/useCallouts';
import { ObjectivesStrip } from './hud/ObjectivesStrip';
import { useChime } from '@/lib/useChime';
import { BuildRow } from './hud/BuildRow';
import { BuildSidePanel } from './hud/BuildSidePanel';
import { AllyRow, EnemyRow, EnemySpellStrip } from './hud/EnemyRow';
import { BuildDetails, HeroNotices, heroNoticeLines, noticeSignature } from './hud/NextItemHero';
import { useVoice } from '@/components/ui/VoiceProvider';
import { killTimes } from '@lolcoach/shared';
import { HudDock, type DockTab } from './hud/HudDock';
import { NoticeOverlay } from './hud/NoticeOverlay';
import { useCompact } from '@/lib/useHudSize';
import { useHud } from '@/lib/useHud';

/**
 * HUD de partida (pensado para 1920×1080 en el segundo monitor, sin scroll):
 * la build completa en una fila compacta (siguiente resaltado); el resto del espacio es para enemigos, objetivos, poder y avisos.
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
  scouting = [],
  metaProfile = 'standard',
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
  /** Scouting de los jugadores con nombre visible (rango y win rate para las tarjetas de «Cara a cara»). */
  scouting?: ScoutedPlayer[];
  metaProfile?: string;
}) {
  const compact = useCompact();
  const hud = useHud('game', snapshot?.gameMode);
  const { notify, noteKills } = useVoice();
  const chime = useChime();
  const showPower = powerWindows && hud.has('power');
  const power = usePower(snapshot, maps, powerWindows);
  const duo = useDuo();
  // Timers de hechizos enemigos (a mano o por voz): los comparten el panel de enemigos y la pestaña Voz.
  const callouts = useCallouts(snapshot, maps);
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

  // Peleas: las muertes de la Live API activan el modo «pelea» del presupuesto de avisos.
  const kills = snapshot ? killTimes(snapshot.events) : [];
  const killCount = kills.length;
  const gameTime = snapshot?.gameTime ?? 0;
  useEffect(() => {
    if (killCount > 0) noteKills(kills, gameTime);
  }, [killCount, noteKills]);
  // Los avisos de la build (venta, botas, visión, «Para vos», IA…) entran al presupuesto cuando cambian.
  const lines = recommendation ? noticeSignature(recommendation) : '';
  const mapsReady = maps.items.size > 0; // sin los nombres cargados no se avisa (saldría «ítem desconocido»)
  useEffect(() => {
    if (recommendation && mapsReady)
      for (const n of heroNoticeLines(recommendation, maps)) notify(n);
  }, [lines, notify, mapsReady]);

  if (!snapshot) return <p className="p-8 text-lg text-dim">Cargando datos de la partida…</p>;
  const supported = supportsRecommendations(snapshot.gameMode, snapshot.mapNumber);
  const me = snapshot.players.find((p) => p.isActive);
  const withAugments = augmentProfileForMode(snapshot.gameMode) !== null;
  const enemies = snapshot.players.filter((p) => me && p.team !== me.team);
  const allies = snapshot.players.filter((p) => me && p.team === me.team);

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

  // En pantallas grandes la build y el cara a cara viven en el panel derecho; en compacto siguen en las pestañas de abajo.
  const sidePanel = !compact && !!recommendation && hud.has('build');
  const noticeSig = recommendation ? noticeSignature(recommendation) : '';
  const hasNotice = noticeSig.replace(/\|/g, '') !== '';
  const jungleOpening = me?.position === 'jungle' && snapshot.gameTime < 150;
  const allTabs: DockTab[] = [
    ...(withAugments
      ? [
          {
            id: 'aug',
            label: 'Aumentos',
            node: (
              <AugmentsCard
                gameMode={snapshot.gameMode}
                championId={me?.championId ?? null}
                maps={maps}
                snapshot={snapshot}
              />
            ),
          },
        ]
      : []),
    ...(recommendation
      ? [
          {
            id: 'avisos',
            label: 'Avisos',
            dot: hasNotice,
            node: <HeroNotices rec={recommendation} maps={maps} />,
          },
          {
            id: 'build',
            label: 'Detalle de la build',
            node: <BuildDetails rec={recommendation} maps={maps} />,
          },
        ]
      : []),
    ...(duo.together && duo.friend ? [{ id: 'duo', label: 'Dúo', node: <DuoCard /> }] : []),
    ...(powerWindows
      ? [
          {
            id: 'picos',
            label: 'Picos de poder',
            node: (
              <PeaksTimeline events={power.events} fresh={power.fresh} teamPeak={power.teamPeak} />
            ),
          },
        ]
      : []),
    ...(snapshot.gameTime < 600
      ? [{ id: 'matchup', label: 'Matchup', node: <MatchupCard sheet={matchup ?? null} compact /> }]
      : []),
    ...(jungleOpening && me
      ? [
          {
            id: 'jungla',
            label: 'Ruta de jungla',
            node: (
              <JungleRouteCard
                championId={me.championId}
                side={me.team === 'ORDER' ? 'blue' : 'red'}
                active
                compact
              />
            ),
          },
        ]
      : []),
    {
      id: 'voz',
      label: 'Voz',
      node: (
        <VoiceCommands snapshot={snapshot} sttAvailable={sttAvailable ?? false} co={callouts} />
      ),
    },
  ];
  // El preset y lo que el usuario eligió deciden qué pestañas hay y en qué orden (dentro de la zona secundaria).
  const TAB_WIDGET: Record<string, string> = {
    aug: 'aug',
    avisos: 'avisos',
    build: 'build',
    duo: 'duo',
    picos: 'picos',
    matchup: 'matchup',
    jungla: 'jungla',
    voz: 'voz',
  };
  const tabs = allTabs
    .filter((t) => !(sidePanel && (t.id === 'build' || t.id === 'matchup')))
    .filter((t) => hud.has(TAB_WIDGET[t.id] ?? t.id))
    .sort((a, b) => hud.rank(TAB_WIDGET[a.id] ?? a.id) - hud.rank(TAB_WIDGET[b.id] ?? b.id));
  const mainOrder = (['power', 'enemies'] as const)
    .filter((id) => hud.has(id))
    .sort((a, b) => hud.rank(a) - hud.rank(b));

  // Prioridad de arriba hacia abajo: timers de objetivos → próximo ítem + «Comprá ahora» + habilidad → estado de la pelea →
  // lo secundario en pestañas plegables. En pantalla de escritorio nada se desplaza; en el celular se apila y se desplaza.
  const dock = (
    <HudDock
      tabs={tabs}
      compact={compact}
      {...(withAugments ? { defaultTab: 'aug' } : { defaultTab: hasNotice ? 'avisos' : 'build' })}
      tall={withAugments && tabs.some((t) => t.id === 'aug')}
    />
  );
  return (
    <div
      className={`flex flex-1 flex-col lg:min-h-0 lg:overflow-hidden ${compact ? 'gap-1.5 p-1.5' : 'gap-3 p-3 sm:p-4'}`}
      data-testid="hud"
      data-compact={compact || undefined}
    >
      <NoticeOverlay />
      {hud.has('objectives') && (
        <div className="shrink-0">
          <ObjectivesStrip snapshot={snapshot} compact={compact} />
        </div>
      )}
      {recommendation ? (
        <BuildRow
          rec={recommendation}
          snapshot={snapshot}
          maps={maps}
          compact={compact}
          onRecalculate={onRecalculate}
        />
      ) : (
        <p className="text-lg text-dim">Calculando la recomendación…</p>
      )}
      <div
        className={
          sidePanel
            ? 'grid min-h-0 flex-1 gap-3 xl:grid-cols-[minmax(0,1fr)_26rem] xl:overflow-hidden'
            : 'contents'
        }
        data-testid="hud-main"
      >
        <div
          className={`flex min-w-0 flex-col ${sidePanel ? 'min-h-0' : 'shrink-0'} ${compact ? 'gap-1.5' : 'gap-2'}`}
        >
          {!hud.has('enemies') && enemies.length > 0 && (
            <EnemySpellStrip
              enemies={enemies}
              maps={maps}
              spellTimers={callouts}
              compact={compact}
            />
          )}
          {sidePanel && allies.length > 0 && <AllyRow allies={allies} maps={maps} />}
          {mainOrder.map((id) =>
            id === 'power' ? (
              showPower && <PowerCard key="power" window={power.window} />
            ) : (
              <EnemyRow
                key="enemies"
                enemies={enemies}
                threat={threat}
                maps={maps}
                compact={compact}
                spellTimers={callouts}
              />
            ),
          )}
          {sidePanel && dock}
        </div>
        {sidePanel && recommendation && (
          <div className="relative hidden min-h-0 xl:block">
            <div className="absolute inset-0 flex flex-col">
              <BuildSidePanel
                rec={recommendation}
                me={me}
                maps={maps}
                snapshot={snapshot}
                matchup={matchup ?? null}
                scouting={scouting}
                profile={metaProfile}
              />
            </div>
          </div>
        )}
      </div>
      {/* Motor de voz: siempre montado en la partida (en el HUD Simple no hay pestaña Voz y la tecla para hablar igual tiene que andar). */}
      <VoiceCommands
        snapshot={snapshot}
        sttAvailable={sttAvailable ?? false}
        co={callouts}
        engine
      />
      {!sidePanel && dock}
    </div>
  );
}
