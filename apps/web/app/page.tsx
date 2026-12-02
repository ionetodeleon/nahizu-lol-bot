'use client';

import { deriveViewState } from '@lolcoach/shared';
import { ChampSelectPanel } from '@/components/ChampSelectPanel';
import { InGamePanel } from '@/components/InGamePanel';
import { PreGameCard } from '@/components/PreGameCard';
import { ProfileScreen } from '@/components/profile/ProfileScreen';
import { SidePanel } from '@/components/hud/SidePanel';
import { AboutDialog } from '@/components/dialogs/AboutDialog';
import { SettingsDialog } from '@/components/dialogs/SettingsDialog';
import { TopBar } from '@/components/TopBar';
import { checkForUpdate, type AvailableUpdate } from '@/lib/tauri';
import { useEffect, useState } from 'react';
import { contextTitle } from '@/lib/title';
import { useAccess } from '@/lib/useAccess';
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
  const [sideOpen, setSideOpen] = usePersistentState('sidePanel', true);
  const [soundOn, setSoundOn] = usePersistentState('sound', false); // apagado por defecto
  const [dialog, setDialog] = useState<'settings' | 'about' | null>(null);
  const [update, setUpdate] = useState<AvailableUpdate | null>(null);
  // Al abrir la app de escritorio se busca una versión nueva (en silencio; en el navegador no hace nada).
  useEffect(() => void checkForUpdate().then(setUpdate), []);
  const c = state.connections;
  const view = deriveViewState(c?.lcu, state.phase);
  const who = state.summoner ? `${state.summoner.gameName}#${state.summoner.tagLine}` : null;
  const title = !state.serverUp
    ? 'Conectando con el server local…'
    : contextTitle({ view, snapshot: state.snapshot, champSelect: state.champSelect, maps });
  const showSide = state.serverUp && view === 'in_game';

  // Instalador sin sesión: primero el código de invitación (se pide una sola vez).
  if (state.serverUp && access?.mode === 'proxy' && !access.signedIn)
    return <Welcome onRedeem={redeem} />;

  return (
    <div className="flex min-h-screen flex-col lg:h-screen lg:overflow-hidden">
      <TopBar
        title={title}
        subtitle={[who, state.mock ? 'MODO MOCK' : null].filter(Boolean).join(' · ') || null}
        connections={c}
        soundOn={soundOn}
        onToggleSound={() => setSoundOn(!soundOn)}
        onOpenSettings={() => setDialog('settings')}
        onOpenAbout={() => setDialog('about')}
        updateVersion={update?.version ?? null}
        onUpdate={() => setDialog('about')}
      />
      {dialog === 'settings' && (
        <SettingsDialog
          settings={state.settings}
          access={access}
          onSignOut={signOut}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog === 'about' && <AboutDialog onClose={() => setDialog(null)} />}
      <div className="flex flex-1 flex-col lg:min-h-0 lg:flex-row">
        <main
          className="flex min-w-0 flex-1 flex-col lg:min-h-0 lg:overflow-y-auto"
          aria-live="polite"
          data-view={view}
        >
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
          ) : view === 'lobby' ? (
            <ProfileScreen maps={maps} />
          ) : view === 'champ_select' ? (
            <ChampSelectPanel
              state={state.champSelect}
              champions={maps.champions}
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
              soundOn={soundOn}
              onRecalculate={
                c?.llm === 'connected' || c?.llm === 'connecting' || c?.llm === 'configured'
                  ? () => state.send({ type: 'recalculate' })
                  : undefined
              }
            />
          ) : (
            <Message title="Terminó la partida">Volvé al lobby para la próxima.</Message>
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
          />
        )}
      </div>
    </div>
  );
}
