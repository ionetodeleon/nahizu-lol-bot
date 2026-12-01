'use client';

import { ConnectionBadge } from '@/components/ConnectionBadge';
import { useServerState } from '@/lib/useServerState';

export default function HomePage() {
  const state = useServerState();
  const c = state.connections;
  return (
    <main className="mx-auto flex min-h-screen max-w-5xl flex-col gap-8 p-10">
      <header>
        <h1 className="text-4xl font-bold tracking-tight">
          LoL <span className="text-accent">Coach</span>
        </h1>
        <p className="mt-2 text-lg text-dim">
          {state.serverUp
            ? state.mock
              ? 'Modo mock: reproduciendo fixtures'
              : 'Esperando al cliente de League of Legends…'
            : 'Conectando con el server local…'}
        </p>
      </header>
      <section aria-label="Conexiones" className="grid grid-cols-2 gap-4 md:grid-cols-4">
        <ConnectionBadge name="Cliente (LCU)" state={c?.lcu} />
        <ConnectionBadge name="Partida (Live API)" state={c?.liveApi} />
        <ConnectionBadge name="API de Riot" state={c?.riotApi} />
        <ConnectionBadge name="IA (LLM)" state={c?.llm} />
      </section>
      <footer className="mt-auto text-sm text-dim">
        {state.serverUp ? 'Server local conectado' : 'Server local sin conexión'} · Data Dragon{' '}
        {state.ddragonVersion ?? 'sin datos'}
      </footer>
    </main>
  );
}
