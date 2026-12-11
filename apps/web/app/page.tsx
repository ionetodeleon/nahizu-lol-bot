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
import { TourLauncher, TourOverlay, TourShortEnd } from '@/components/tour/TourOverlay';
import { applyScene } from '@/lib/tour/scenes';
import { NEWS } from '@/lib/tour/chapters';
import { WHATS_NEW } from '@/lib/news';
import { NewsDialog } from '@/components/dialogs/NewsDialog';

/** Todas las novedades conocidas: una instalación nueva ya las vio (no se le ofrece «lo nuevo» de algo que nunca tuvo distinto). */
const ALL_NEWS_IDS = [...new Set([...NEWS.map((n) => n.id), ...WHATS_NEW.map((n) => n.id)])];
import { currentStep, setTourEndHandler, startTour, triedIt, useTour } from '@/lib/tour/tourStore';
import { putSettings } from '@/lib/putSettings';
import { ScreenTip } from '@/components/onboarding/ScreenTip';
import { PreGameCard } from '@/components/PreGameCard';
import { PostGameScreen } from '@/components/PostGameScreen';
import { ProfileScreen } from '@/components/profile/ProfileScreen';
import { SidePanel } from '@/components/hud/SidePanel';
import { AboutDialog } from '@/components/dialogs/AboutDialog';
import { ReportDialog } from '@/components/dialogs/ReportDialog';
import { SettingsDialog } from '@/components/dialogs/SettingsDialog';
import { TopBar } from '@/components/TopBar';
import { useEffect, useMemo, useRef, useState } from 'react';
import { contextTitle, liveLabel } from '@/lib/title';
import { Sidebar, type NavItem, type SectionId } from '@/components/shell/Sidebar';
import { PageHeader } from '@/components/shell/PageHeader';
import { REGION_LABEL } from '@/components/TopBar';
import { UpdatePrompt } from '@/components/UpdatePrompt';
import { UpgradeRequired } from '@/components/UpgradeRequired';
import { useAccess } from '@/lib/useAccess';
import { useUpdater } from '@/lib/useUpdater';
import { useDdragon } from '@/lib/useDdragon';
import { ServerDown } from '@/components/ServerDown';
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

/** Aviso discreto de «Novedades» (una vez por versión, solo después de actualizar). */
function NewsOffer({ seen, onOpen }: { seen: string[]; onOpen: () => void }) {
  const latest = WHATS_NEW[0];
  const [hidden, setHidden] = useState(false);
  if (!latest || hidden || seen.includes(latest.id)) return null;
  return (
    <div
      className="toast-in fixed bottom-4 right-4 z-[70] flex max-w-xs flex-col gap-2 rounded-xl border border-accent/50 bg-raised p-3 text-sm shadow-2xl"
      data-testid="news-offer"
    >
      <p>
        Novedades de la {latest.version}: {latest.headline}.
      </p>
      <div className="flex gap-2">
        <button
          type="button"
          onClick={onOpen}
          className="rounded-lg bg-accent px-3 py-1 font-semibold text-bg"
          data-testid="news-see"
        >
          Ver novedades
        </button>
        <button
          type="button"
          onClick={() => {
            setHidden(true);
            void putSettings({ newsSeen: [...seen, latest.id] });
          }}
          className="rounded-lg border border-line px-3 py-1"
          data-testid="news-dismiss"
        >
          Ahora no
        </button>
      </div>
    </div>
  );
}

export default function HomePage() {
  const live = useServerState();
  // Durante el tour la app real se dibuja con una escena de ejemplo (sin tocar tu cliente ni tu partida).
  const tour = useTour();
  const tourCur = currentStep(tour.run);
  const [demoImport, setDemoImport] = useState(false);
  const state = useMemo(() => {
    if (!tourCur) return live;
    const scene = applyScene(live, tourCur.step.scene ?? tourCur.group.scene);
    return {
      ...scene,
      importResult: demoImport
        ? {
            what: 'all' as const,
            ok: true,
            message: 'Importé runas, hechizos e item set (de ejemplo).',
            auto: false,
            parts: [],
            at: Date.now(),
          }
        : null,
      send: (cmd: Parameters<typeof live.send>[0]) => {
        if (cmd.type === 'import') {
          setDemoImport(true);
          triedIt('import');
        }
      },
    };
  }, [live, tourCur?.step.id, tourCur?.group.id, demoImport]);
  useEffect(() => {
    if (!tourCur) setDemoImport(false);
  }, [tourCur]);
  // Al terminar un tour: marcar la introducción como vista (y las novedades, si fue el tour completo o las novedades).
  const seenNews = live.settings?.newsSeen;
  useEffect(() => {
    setTourEndHandler((kind, _finished, news) => {
      const patch: { onboarded?: boolean; newsSeen?: string[] } = {};
      if (kind === 'full' || kind === 'short') {
        patch.onboarded = true;
        patch.newsSeen = ALL_NEWS_IDS;
      } else if (kind === 'news' && news)
        patch.newsSeen = [...new Set([...(seenNews ?? []), news.id])];
      if (Object.keys(patch).length > 0) void putSettings(patch);
    });
  }, [seenNews]);
  const { access, redeem, signOut } = useAccess();
  const maps = useDdragon(state.ddragonVersion);
  // null = automático: abierto en pantalla grande y plegado en modo compacto; al tocarlo se recuerda lo que elegiste.
  const [sidePref, setSidePref] = usePersistentState<boolean | null>('sidePanelPref', null);
  const compactWindow = useCompact();
  const sideOpen = sidePref ?? !compactWindow;
  const setSideOpen = setSidePref;
  const [soundOn, setSoundOn] = usePersistentState('sound', false); // apagado por defecto
  const [dialog, setDialog] = useState<'settings' | 'about' | 'report' | 'news' | null>(null);
  // Abrir las novedades las marca como vistas.
  const openNews = () => {
    setDialog('news');
    const seen = live.settings?.newsSeen ?? [];
    const latest = WHATS_NEW[0]?.id;
    if (latest && !seen.includes(latest)) void putSettings({ newsSeen: [...seen, latest] });
  };
  // Los pasos de Configuración abren esa ventana; al terminar el tour se cierra.
  const tourUi = tourCur?.step.ui;
  useEffect(() => {
    if (!tourCur) return;
    setDialog(tourUi === 'settings' ? 'settings' : null);
  }, [tourUi, tourCur?.step.id]);
  const tourWasOpen = useRef(false);
  useEffect(() => {
    const was = tourWasOpen.current;
    tourWasOpen.current = !!tour.run;
    if (!tour.run && was) setDialog((d) => (d === 'settings' ? null : d));
  }, [tour.run]);
  // Modo de la última partida (el fin de partida ya no tiene snapshot, pero su HUD se personaliza por modo).
  const lastMode = useRef<string | null>(null);
  if (state.snapshot) lastMode.current = state.snapshot.gameMode;
  const c = state.connections;
  const rawView = deriveViewState(c?.lcu, state.phase);
  // El resumen de fin de partida se queda hasta que el usuario lo cierre (aunque el cliente vuelva al lobby, entre en cola o abra otro champ select).
  const [endOpen, setEndOpen] = useState(false);
  useEffect(() => {
    if (rawView === 'post_game') setEndOpen(true);
    else if (rawView === 'in_game' || rawView === 'loading') setEndOpen(false);
  }, [rawView]);
  const view =
    !tourCur && endOpen && rawView !== 'in_game' && rawView !== 'loading' ? 'post_game' : rawView;
  // Qué se jugó (el fin de partida ya no tiene snapshot): para el resumen simple de la Herramienta de práctica.
  const lastGame = useRef<{
    mode: string;
    champion: string;
    durationSec: number;
    items: number[];
  } | null>(null);
  if (state.snapshot) {
    const me = state.snapshot.players.find((p) => p.isActive);
    lastGame.current = {
      mode: state.snapshot.gameMode,
      champion: me?.championName ?? '',
      durationSec: state.snapshot.gameTime,
      items: (me?.items ?? []).map((i) => i.id),
    };
  }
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
  // Sección elegida a mano en la barra lateral (`null` = la app sigue sola la fase del cliente).
  const [section, setSection] = useState<Exclude<SectionId, 'live' | 'home'> | null>(null);
  const [champQuery, setChampQuery] = useState('');
  /** Riot ID que se está mirando desde el buscador (null = nada). */
  const [lookupId, setLookupId] = useState<string | null>(null);
  useEffect(() => {
    setSection(null);
    setLookupId(null);
  }, [rawView]); // al cambiar de fase, vuelve a seguir la fase
  const patchSummary = usePatchSummary();

  const navItems: NavItem[] = [
    { id: 'live', label: 'Partida actual', testId: 'tab-main' },
    { id: 'home', label: 'Inicio', testId: 'tab-home' },
    { id: 'champions', label: 'Campeones', testId: 'tab-champions' },
    {
      id: 'patch',
      label: 'Parche',
      testId: 'tab-patch',
      dot: !!patchSummary && patchSummary.mineCount > 0,
    },
    { id: 'history', label: 'Historial', testId: 'open-postgame' },
  ];
  const activeSection: SectionId =
    section ??
    (view === 'post_game' && rawView !== 'post_game'
      ? 'history'
      : view === 'lobby' || view === 'client_closed'
        ? 'home'
        : 'live');

  // Versión por debajo de la mínima del proxy: pantalla bloqueante con un solo botón.
  if (state.serverUp && access?.mode === 'proxy' && access.blocked)
    return <UpgradeRequired minVersion={access.minVersion} current={access.appVersion} />;

  // Instalador sin sesión: primero el código de invitación (se pide una sola vez).
  if (state.serverUp && access?.mode === 'proxy' && !access.signedIn)
    return <Welcome onRedeem={redeem} notice={access?.notice} />;

  return (
    <HudProvider preset={state.settings?.hudPreset} custom={state.settings?.hudCustom}>
      <DuoProvider
        snapshot={state.snapshot}
        recommendation={state.recommendation}
        pregame={state.pregame}
        me={who}
        maps={maps}
      >
        <div className="flex min-h-screen flex-col-reverse lg:h-screen lg:flex-row lg:overflow-hidden">
          <Sidebar
            items={navItems}
            active={activeSection}
            onSelect={(id) => {
              setLookupId(null);
              if (id === 'history') {
                setSection(null);
                setEndOpen(true);
              } else if (id === 'live' || id === 'home') {
                setSection(null);
                setEndOpen(false);
              } else setSection(id);
            }}
            onOpenSettings={() => setDialog('settings')}
            onOpenAbout={() => setDialog('about')}
          />
          <div className="flex min-w-0 flex-1 flex-col lg:min-h-0">
            <TopBar
              riotId={who}
              liveLabel={liveLabel(view)}
              champions={maps.champions}
              region={REGION_LABEL[state.settings?.region ?? 'la2'] ?? 'LAS'}
              onSearch={(q) => {
                if (/^.+#[\p{L}\p{N}]{2,}$/u.test(q)) {
                  setLookupId(q);
                  return;
                }
                setLookupId(null);
                setChampQuery(q);
                setSection('champions');
              }}
              connections={c}
              connectionDetails={state.connectionDetails}
              soundOn={soundOn}
              onToggleSound={() => setSoundOn(!soundOn)}
              onOpenSettings={() => setDialog('settings')}
              onOpenNews={openNews}
              onOpenReport={() => setDialog('report')}
              updateVersion={upd.update?.version ?? null}
              onUpdate={upd.reopen}
              mock={state.mock}
            />
            <VoiceUnlock />
            {dialog === 'settings' && (
              <SettingsDialog
                settings={state.settings}
                access={access}
                onSignOut={signOut}
                onShowIntro={() => {
                  setDialog(null);
                  startTour('full');
                }}
                onClose={() => setDialog(null)}
              />
            )}
            {dialog === 'about' && (
              <AboutDialog onClose={() => setDialog(null)} onReport={() => setDialog('report')} />
            )}
            {dialog === 'report' && <ReportDialog onClose={() => setDialog(null)} />}
            {dialog === 'news' && (
              <NewsDialog seen={live.settings?.newsSeen ?? []} onClose={() => setDialog(null)} />
            )}
            {live.serverUp && live.settings && !live.settings.onboarded && !tour.run && (
              <TourLauncher
                settings={live.settings}
                onSkip={() => void putSettings({ onboarded: true, newsSeen: ALL_NEWS_IDS })}
              />
            )}
            <TourOverlay settings={live.settings} />
            <TourShortEnd />
            {live.serverUp && live.settings?.onboarded && !tour.run && !dialog && (
              <NewsOffer seen={live.settings.newsSeen} onOpen={openNews} />
            )}
            {state.serverUp && !dialog && !tour.run && (
              <ScreenTip view={view} settings={state.settings} />
            )}
            <div className="flex flex-1 flex-col lg:min-h-0 lg:flex-row">
              <main
                className="flex min-w-0 flex-1 flex-col lg:min-h-0 lg:overflow-y-auto"
                aria-live="polite"
                data-view={view}
              >
                {(view === 'lobby' || view === 'champ_select') && state.serverUp && (
                  <TiltBanner settings={state.settings} />
                )}
                {state.serverUp && view !== 'client_closed' && (
                  <PageHeader
                    title={
                      lookupId
                        ? 'Jugador'
                        : section === 'champions'
                          ? 'Campeones'
                          : section === 'patch'
                            ? 'Parche'
                            : title
                    }
                    subtitle={state.mock ? 'MODO MOCK' : null}
                  />
                )}
                {!state.serverUp ? (
                  <ServerDown />
                ) : view === 'client_closed' ? (
                  <Message title="Abrí el cliente de League of Legends">
                    {c?.lcu === 'connecting'
                      ? 'Cliente detectado, conectando…'
                      : 'No detecto el cliente. Apenas lo abras me conecto solo.'}
                  </Message>
                ) : lookupId ? (
                  <ProfileScreen
                    maps={maps}
                    lookupId={lookupId}
                    version={state.ddragonVersion}
                    onCloseLookup={() => setLookupId(null)}
                  />
                ) : section === 'patch' ? (
                  <PatchScreen summary={patchSummary} maps={maps} />
                ) : section === 'champions' ? (
                  <ChampionExplorer
                    maps={maps}
                    champSelectChampion={
                      view === 'champ_select' ? (state.champSelect?.myChampionId ?? null) : null
                    }
                    send={state.send}
                    initialQuery={champQuery}
                  />
                ) : view === 'lobby' ? (
                  <ProfileScreen
                    maps={maps}
                    version={state.ddragonVersion}
                    scouting={state.scouting}
                    riotState={c?.riotApi}
                  />
                ) : view === 'champ_select' ? (
                  <ChampSelectPanel
                    state={state.champSelect}
                    champions={maps.champions}
                    maps={maps}
                    draft={<DraftCard advice={state.draft} champions={maps.champions} />}
                    matchup={<MatchupCard sheet={state.matchup} />}
                    draftPhase={state.draft?.phase ?? null}
                    advice={state.draft}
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
                    scouting={state.scouting}
                    metaProfile={state.settings?.metaProfile ?? 'standard'}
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
                  <PostGameScreen
                    maps={maps}
                    riotId={who}
                    gameMode={lastMode.current}
                    onClose={() => setEndOpen(false)}
                    closeLabel={rawView === 'post_game' ? 'Volver al lobby' : 'Cerrar'}
                    newChampSelect={rawView === 'champ_select'}
                    practice={lastGame.current?.mode === 'PRACTICETOOL' ? lastGame.current : null}
                  />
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
        </div>
      </DuoProvider>
    </HudProvider>
  );
}
