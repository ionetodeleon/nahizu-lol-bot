'use client';

import { VIEW_LABEL, deriveViewState, type ViewState } from '@lolcoach/shared';
import { ChampSelectPanel } from '@/components/ChampSelectPanel';
import { ConnectionBadge } from '@/components/ConnectionBadge';
import { ScoutingPanel } from '@/components/ScoutingPanel';
import { PreGameCard } from '@/components/PreGameCard';
import { InGamePanel } from '@/components/InGamePanel';
import { useDdragon } from '@/lib/useDdragon';
import { useServerState } from '@/lib/useServerState';

const STEPS: ViewState[] = ['lobby', 'champ_select', 'loading', 'in_game', 'post_game'];

function Message({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-3">
      <h2 className="text-4xl font-bold">{title}</h2>
      {children && <p className="max-w-2xl text-xl text-dim">{children}</p>}
    </div>
  );
}

export default function HomePage() {
  const state = useServerState();
  const maps = useDdragon(state.ddragonVersion);
  const c = state.connections;
  const view = deriveViewState(c?.lcu, state.phase);
  const who = state.summoner ? `${state.summoner.gameName}#${state.summoner.tagLine}` : null;

  return (
    <main className="mx-auto flex min-h-screen max-w-6xl flex-col gap-8 p-8">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">
            Nahizu <span className="text-accent">Sensei</span>
          </h1>
          <p className="text-dim">
            {who ?? 'Sin sesión'}
            {state.mock ? ' · MODO MOCK' : ''}
          </p>
        </div>
        <section aria-label="Conexiones" className="flex flex-wrap gap-2">
          <ConnectionBadge name="Cliente" state={c?.lcu} />
          <ConnectionBadge name="Partida" state={c?.liveApi} />
          <ConnectionBadge name="Riot API" state={c?.riotApi} />
          <ConnectionBadge name="IA" state={c?.llm} />
        </section>
      </header>

      <nav aria-label="Etapa" className="flex gap-2 text-sm">
        {STEPS.map((s) => (
          <span
            key={s}
            className={`rounded-full border px-3 py-1 ${
              s === view
                ? 'border-accent bg-accent/15 font-semibold text-accent'
                : 'border-line text-dim'
            }`}
          >
            {VIEW_LABEL[s]}
          </span>
        ))}
      </nav>

      <section className="flex-1" aria-live="polite" data-view={view}>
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
          <Message title="Estás en el lobby">
            Cuando arranque la selección de campeones te muestro runas y hechizos.
          </Message>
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
          <div className="flex flex-col gap-6">
            <InGamePanel
              snapshot={state.snapshot}
              events={state.events}
              maps={maps}
              recommendation={state.recommendation}
              threat={state.threat}
              history={state.history}
              onRecalculate={
                c?.llm === 'connected' || c?.llm === 'connecting' || c?.llm === 'configured'
                  ? () => state.send({ type: 'recalculate' })
                  : undefined
              }
            />
            <ScoutingPanel players={state.scouting} maps={maps} riotState={c?.riotApi} />
          </div>
        ) : (
          <Message title="Terminó la partida">Volvé al lobby para la próxima.</Message>
        )}
      </section>

      <footer className="text-sm text-dim">
        {state.serverUp ? 'Server local conectado' : 'Server local sin conexión'} · Data Dragon{' '}
        {state.ddragonVersion ?? 'sin datos'}
      </footer>
    </main>
  );
}
