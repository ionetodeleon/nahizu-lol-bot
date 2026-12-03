'use client';

import { deriveViewState } from '@lolcoach/shared';
import { ChampSelectPanel } from '@/components/ChampSelectPanel';
import { TiltBanner } from '@/components/TiltBanner';
import { VoiceUnlock } from '@/components/ui/VoiceUnlock';
import { PatchScreen } from '@/components/PatchScreen';
import { useSttAvailable } from '@/lib/useSttAvailable';
import { DuoProvider } from '@/lib/useDuo';
import { useWakeLock } from '@/lib/useWakeLock';
import { usePatchSummary } from '@/lib/usePatch';
import { ChampionExplorer } from '@/components/ChampionExplorer';
import { DraftCard } from '@/components/DraftCard';
import { MatchupCard } from '@/components/MatchupCard';
import { useCompact } from '@/lib/useHudSize';
import { InGamePanel } from '@/components/InGamePanel';
import { HudProvider } from '@/lib/useHud';
import { Onboarding } from '@/components/onboarding/Onboarding';
import { ScreenTip } from '@/components/onboarding/ScreenTip';
import { PreGameCard } from '@/components/PreGameCard';
import { PostGameScreen } from '@/components/PostGameScreen';
import { ProfileScreen } from '@/components/profile/ProfileScreen';
import { SidePanel } from '@/components/hud/SidePanel';
import { AboutDialog } from '@/components/dialogs/AboutDialog';
import { ReportDialog } from '@/components/dialogs/ReportDialog';
import { SettingsDialog } from '@/components/dialogs/SettingsDialog';
import { TopBar } from '@/components/TopBar';
import { useRef, useState } from 'react';
import { contextTitle } from '@/lib/title';
import { UpdatePrompt } from '@/components/UpdatePrompt';
import { UpgradeRequired } from '@/components/UpgradeRequired';
import { useAccess } from '@/lib/useAccess';
import { useUpdater } from '@/lib/useUpdater';
import { useDdragon } from '@/lib/useDdragon';
import { Welcome } from '@/components/Welcome';
import { usePersistentState } from '@/lib/usePersistentState';
import { useServerState } from '@/lib/useServerState';

function Message({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <div className="flex flex-1 flex-col items-start justify-center gap-3 p-12">
      <h2 className="text-4xl font-bold tracking-tight">{title}</h2>
      {children && <p className="max-w-2xl text-xl text-dim">{children}</p>}
    </div>
  );
}

export default function HomePage() {
  const state = useServerState();
  const { access, redeem, signOut } = useAccess();
  const maps = useDdragon(state.ddragonVersion);
  // null = automático: abierto en pantalla grande y plegado en modo compacto; al tocarlo se recuerda lo que elegiste.
  const [sidePref, setSidePref] = usePersistentState<boolean | null>('sidePanelPref', null);
  const compactWindow = useCompact();
  const sideOpen = sidePref ?? !compactWindow;
  const setSideOpen = setSidePref;
  const [soundOn, setSoundOn] = usePersistentState('sound', false); // apagado por defecto
  const [dialog, setDialog] = useState<'settings' | 'about' | 'report' | 'intro' | null>(null);
  // Modo de la última partida (el fin de partida ya no tiene snapshot, pero su HUD se personaliza por modo).
  const lastMode = useRef<string | null>(null);
  if (state.snapshot) lastMode.current = state.snapshot.gameMode;
  const c = state.connections;
  const view = deriveViewState(c?.lcu, state.phase);
  // Versión nueva: se revisa al abrir y cada 2 h, nunca en medio de una partida.
  const upd = useUpdater(
    view === 'in_game' || view === 'loading',
    state.serverUp && !!state.connections,
  );
  const who = state.summoner ? `${state.summoner.gameName}#${state.summoner.tagLine}` : null;
  const title = !state.serverUp
    ? 'Conectando con el server local…'
    : contextTitle({ view, snapshot: state.snapshot, champSelect: state.champSelect, maps });
  const showSide = state.serverUp && view === 'in_game';
  // Con la partida en curso la pantalla (sobre todo la del celular) no se apaga.
  useWakeLock(state.serverUp && (view === 'in_game' || view === 'loading'));
  // Explorador de campeones: disponible en el lobby y en el champ select (ahí ofrece «Importar runas»).
  const sttAvailable = useSttAvailable();
  const [explore, setExplore] = useState(false);
  const [patchTab, setPatchTab] = useState(false);
  const patchSummary = usePatchSummary();
  const canExplore = state.serverUp && (view === 'lobby' || view === 'champ_select');

  // Versión por debajo de la mínima del proxy: pantalla bloqueante con un solo botón.
  if (state.serverUp && access?.mode === 'proxy' && access.blocked)
    return <UpgradeRequired minVersion={access.minVersion} current={access.appVersion} />;

  // Instalador sin sesión: primero el código de invitación (se pide una sola vez).
  if (state.serverUp && access?.mode === 'proxy' && !access.signedIn)
    return <Welcome onRedeem={redeem} />;

  return (
    <HudProvider preset={state.settings?.hudPreset} custom={state.settings?.hudCustom}>
      <DuoProvider
        snapshot={state.snapshot}
        recommendation={state.recommendation}
        pregame={state.pregame}
        me={who}
        maps={maps}
      >
        <div className="flex min-h-screen flex-col lg:h-screen lg:overflow-hidden">
          <TopBar
            title={title}
            subtitle={[who, state.mock ? 'MODO MOCK' : null].filter(Boolean).join(' · ') || null}
            connections={c}
            soundOn={soundOn}
            onToggleSound={() => setSoundOn(!soundOn)}
            onOpenSettings={() => setDialog('settings')}
            onOpenAbout={() => setDialog('about')}
            updateVersion={upd.update?.version ?? null}
            onUpdate={upd.reopen}
          />
          <VoiceUnlock />
          {dialog === 'settings' && (
            <SettingsDialog
              settings={state.settings}
              access={access}
              onSignOut={signOut}
              onShowIntro={() => setDialog('intro')}
              onClose={() => setDialog(null)}
            />
          )}
          {dialog === 'about' && (
            <AboutDialog onClose={() => setDialog(null)} onReport={() => setDialog('report')} />
          )}
          {dialog === 'report' && <ReportDialog onClose={() => setDialog(null)} />}
          {(dialog === 'intro' || (state.settings && !state.settings.onboarded)) && (
            <Onboarding settings={state.settings} onFinish={() => setDialog(null)} />
          )}
          {state.serverUp && !dialog && <ScreenTip view={view} settings={state.settings} />}
          <div className="flex flex-1 flex-col lg:min-h-0 lg:flex-row">
            <main
              className="flex min-w-0 flex-1 flex-col lg:min-h-0 lg:overflow-y-auto"
              aria-live="polite"
              data-view={view}
            >
              {(view === 'lobby' || view === 'champ_select') && state.serverUp && (
                <TiltBanner settings={state.settings} />
              )}
              {canExplore && (
                <nav
                  className="flex gap-2 px-3 pt-3 sm:px-6"
                  role="tablist"
                  aria-label="Secciones"
                  data-testid="view-tabs"
                >
                  {(
                    [
                      [false, view === 'lobby' ? 'Perfil' : 'Champ select'],
                      [true, 'Campeones'],
                      ...(view === 'lobby'
                        ? ([
                            [
                              'patch',
                              `Parche${patchSummary && patchSummary.mineCount > 0 ? ` (${patchSummary.mineCount})` : ''}`,
                            ],
                          ] as const)
                        : []),
                    ] as const
                  ).map(([isExplore, label]) => (
                    <button
                      key={label}
                      type="button"
                      role="tab"
                      aria-selected={
                        isExplore === 'patch' ? patchTab : isExplore === explore && !patchTab
                      }
                      onClick={() => {
                        setPatchTab(isExplore === 'patch');
                        setExplore(isExplore === true);
                      }}
                      className={`rounded-full border px-4 py-1.5 text-sm font-semibold ${
                        (isExplore === 'patch' ? patchTab : isExplore === explore && !patchTab)
                          ? 'border-accent/60 bg-accent/10 text-accent'
                          : 'border-line text-dim hover:text-ink'
                      }`}
                      data-testid={
                        isExplore === 'patch'
                          ? 'tab-patch'
                          : isExplore
                            ? 'tab-champions'
                            : 'tab-main'
                      }
                    >
                      {label}
                    </button>
                  ))}
                </nav>
              )}
              {!state.serverUp ? (
                <Message title="Conectando con el server local…">
                  Si esto no avanza, revisá que el server esté corriendo (<code>pnpm dev</code>).
                </Message>
              ) : view === 'client_closed' ? (
                <Message title="Abrí el cliente de League of Legends">
                  {c?.lcu === 'connecting'
                    ? 'Cliente detectado, conectando…'
                    : 'No detecto el cliente. Apenas lo abras me conecto solo.'}
                </Message>
              ) : canExplore && view === 'lobby' && patchTab ? (
                <PatchScreen summary={patchSummary} maps={maps} />
              ) : canExplore && explore ? (
                <ChampionExplorer
                  maps={maps}
                  champSelectChampion={
                    view === 'champ_select' ? (state.champSelect?.myChampionId ?? null) : null
                  }
                  send={state.send}
                />
              ) : view === 'lobby' ? (
                <ProfileScreen maps={maps} />
              ) : view === 'champ_select' ? (
                <ChampSelectPanel
                  state={state.champSelect}
                  champions={maps.champions}
                  maps={maps}
                  draft={<DraftCard advice={state.draft} champions={maps.champions} />}
                  matchup={<MatchupCard sheet={state.matchup} />}
                  pregame={
                    <PreGameCard
                      rec={state.pregame}
                      maps={maps}
                      settings={state.settings}
                      importResult={state.importResult}
                      send={state.send}
                    />
                  }
                />
              ) : view === 'loading' ? (
                <Message title="Cargando la partida…" />
              ) : view === 'in_game' ? (
                <InGamePanel
                  snapshot={state.snapshot}
                  maps={maps}
                  recommendation={state.recommendation}
                  threat={state.threat}
                  matchup={state.matchup}
                  history={state.history}
                  sttAvailable={sttAvailable}
                  powerWindows={state.settings?.powerWindows === true}
                  soundOn={soundOn}
                  onRecalculate={
                    c?.llm === 'connected' || c?.llm === 'connecting' || c?.llm === 'configured'
                      ? () => state.send({ type: 'recalculate' })
                      : undefined
                  }
                />
              ) : (
                <PostGameScreen maps={maps} riotId={who} gameMode={lastMode.current} />
              )}
            </main>
            {showSide && (
              <SidePanel
                open={sideOpen}
                onToggle={() => setSideOpen(!sideOpen)}
                scouting={state.scouting}
                riotState={c?.riotApi}
                history={state.history}
                events={state.events}
                maps={maps}
                compact={compactWindow}
              />
            )}
          </div>
          {upd.visible && upd.update && (
            <UpdatePrompt
              update={upd.update}
              installing={upd.phase === 'installing'}
              progress={upd.progress}
              error={upd.error}
              onNow={() => void upd.installNow()}
              onLater={() => void upd.later()}
            />
          )}
        </div>
      </DuoProvider>
    </HudProvider>
  );
}
