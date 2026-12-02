'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { SERVER_URL } from '@/lib/config';
import { mmss } from '@/lib/format';
import { useDdragon } from '@/lib/useDdragon';
import { useServerState } from '@/lib/useServerState';

/** Lo que devuelve `GET /api/dev/state` (ver `apps/server/src/sim/service.ts`). */
interface SimStatus {
  scenarios: Array<{ name: string; title: string; description?: string; bug?: string }>;
  scenario: { name: string; title: string; description?: string; bug?: string };
  json: string;
  phase: 'Lobby' | 'ChampSelect' | 'InProgress' | 'EndOfGame';
  playing: boolean;
  speed: number;
  game: {
    t: number;
    start: number;
    end: number;
    frame: number;
    frames: number;
    gold: number;
    note: string | null;
  } | null;
  champSelect: { step: number; steps: number; t: number } | null;
  enemies: Array<{
    champion: string;
    items: number[];
    level: number;
    kills: number;
    deaths: number;
  }>;
  me: { champion: string; items: number[]; level: number };
  lcu: {
    perkPages: Array<{ id: number; name: string; isActive: boolean }>;
    spells: { d: number; f: number };
    itemSets: { itemSets?: Array<{ title?: string }> };
    calls: Array<{ at: number; method: string; summary: string }>;
  };
}

const PHASES: Array<[SimStatus['phase'], string]> = [
  ['Lobby', 'Lobby'],
  ['ChampSelect', 'Champ select'],
  ['InProgress', 'En juego'],
  ['EndOfGame', 'Fin'],
];

const btn =
  'rounded-lg border border-line bg-raised px-3 py-1.5 text-sm font-semibold hover:border-accent disabled:opacity-40';

function DevPanel() {
  const server = useServerState();
  const maps = useDdragon(server.ddragonVersion);
  const [st, setSt] = useState<SimStatus | null>(null);
  const [off, setOff] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState<string | null>(null);
  const [pick, setPick] = useState('');

  const refresh = useCallback(async () => {
    try {
      const res = await fetch(`${SERVER_URL}/api/dev/state`);
      if (!res.ok) throw new Error(String(res.status));
      setSt((await res.json()) as SimStatus);
      setOff(false);
    } catch {
      setOff(true);
    }
  }, []);
  useEffect(() => {
    void refresh();
    const t = setInterval(() => void refresh(), 700);
    return () => clearInterval(t);
  }, [refresh]);

  const send = useCallback(async (body: Record<string, unknown>) => {
    setError(null);
    try {
      const res = await fetch(`${SERVER_URL}/api/dev/control`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const json = (await res.json()) as SimStatus | { error: string };
      if (!res.ok) setError('error' in json ? json.error : `Error ${res.status}`);
      else setSt(json as SimStatus);
    } catch {
      setError('No pude hablar con el server.');
    }
  }, []);

  const itemOptions = useMemo(
    () =>
      [...maps.items.values()]
        .filter((i) => ['legendary', 'component', 'boots', 'starter', 'other'].includes(i.kind))
        .sort((a, b) => a.name.localeCompare(b.name, 'es')),
    [maps.items],
  );
  const pickedId = itemOptions.find((i) => i.name.toLowerCase() === pick.trim().toLowerCase())?.id;
  const itemName = (id: number) => maps.items.get(id)?.name ?? `ítem ${id}`;

  if (off && !st)
    return (
      <main className="p-8 text-lg">
        <h1 className="text-3xl font-bold">Simulador apagado</h1>
        <p className="mt-2 text-dim">
          Este panel solo existe con el simulador. Corré{' '}
          <code className="text-accent">pnpm dev:mock</code> y volvé a abrir esta página.
        </p>
      </main>
    );
  if (!st) return <main className="p-8 text-dim">Conectando con el simulador…</main>;

  const g = st.game;
  const act = (event: Record<string, unknown>) => void send({ action: 'act', event });

  return (
    <div className="flex h-screen flex-col lg:flex-row" data-testid="dev">
      <aside className="flex w-full flex-col gap-5 overflow-y-auto border-line bg-panel p-4 text-sm lg:w-[440px] lg:border-r">
        <header>
          <h1 className="text-xl font-bold">Simulador</h1>
          <p className="text-dim">Prueba cada etapa sin jugar. La app está a la derecha.</p>
        </header>

        <section className="flex flex-col gap-2">
          <label className="flex flex-col gap-1">
            <span className="font-semibold">Escenario</span>
            <select
              className="rounded-lg border border-line bg-bg px-2 py-1.5"
              value={st.scenario.name}
              onChange={(e) => void send({ action: 'load', name: e.target.value })}
              data-testid="dev-scenario"
            >
              {st.scenarios.map((s) => (
                <option key={s.name} value={s.name}>
                  {s.title}
                </option>
              ))}
            </select>
          </label>
          {st.scenario.description && <p className="text-dim">{st.scenario.description}</p>}
          {st.scenario.bug && <p className="text-accent">Bug: {st.scenario.bug}</p>}
        </section>

        <section className="flex flex-wrap gap-2" aria-label="Fase">
          {PHASES.map(([p, label]) => (
            <button
              key={p}
              type="button"
              className={`${btn} ${st.phase === p ? 'border-accent text-accent' : ''}`}
              onClick={() => void send({ action: 'phase', phase: p })}
              data-testid={`dev-phase-${p}`}
            >
              {label}
            </button>
          ))}
        </section>

        {st.phase === 'ChampSelect' && st.champSelect && (
          <section className="flex flex-col gap-2">
            <div className="flex items-center gap-2">
              <button
                type="button"
                className={btn}
                onClick={() => void send({ action: 'csStep', step: st.champSelect!.step - 1 })}
              >
                ◀
              </button>
              <span className="num">
                Paso {st.champSelect.step + 1} / {st.champSelect.steps}
              </span>
              <button
                type="button"
                className={btn}
                onClick={() => void send({ action: 'csStep', step: st.champSelect!.step + 1 })}
                data-testid="dev-cs-next"
              >
                ▶
              </button>
              <button
                type="button"
                className={btn}
                onClick={() => void send({ action: st.playing ? 'pause' : 'play' })}
              >
                {st.playing ? 'Pausar' : 'Reproducir'}
              </button>
            </div>
          </section>
        )}

        {st.phase === 'InProgress' && g && (
          <section className="flex flex-col gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                className={btn}
                onClick={() => void send({ action: 'step', delta: -1 })}
              >
                ⏮
              </button>
              <button
                type="button"
                className={btn}
                onClick={() => void send({ action: st.playing ? 'pause' : 'play' })}
                data-testid="dev-play"
              >
                {st.playing ? 'Pausar' : 'Reproducir'}
              </button>
              <button
                type="button"
                className={btn}
                onClick={() => void send({ action: 'step', delta: 1 })}
                data-testid="dev-step"
              >
                ⏭
              </button>
              <select
                className="rounded-lg border border-line bg-bg px-2 py-1.5"
                value={st.speed}
                onChange={(e) => void send({ action: 'speed', speed: Number(e.target.value) })}
                aria-label="Velocidad"
              >
                {[1, 4, 8, 15, 30, 60].map((x) => (
                  <option key={x} value={x}>
                    ×{x}
                  </option>
                ))}
              </select>
              <span className="num ml-auto text-lg font-semibold" data-testid="dev-time">
                {mmss(g.t)}
              </span>
            </div>
            <input
              type="range"
              min={g.start}
              max={g.end}
              step={5}
              value={g.t}
              onChange={(e) => void send({ action: 'seek', t: Number(e.target.value) })}
              aria-label="Tiempo de partida"
              className="accent-[var(--color-accent)]"
            />
            <p className="text-dim">
              Cuadro {g.frame + 1}/{g.frames} · oro{' '}
              <span className="num">{Math.round(g.gold)}</span>
              {g.note ? ` · ${g.note}` : ''}
            </p>
          </section>
        )}

        {st.phase === 'InProgress' && (
          <section className="flex flex-col gap-3">
            <h2 className="font-semibold">Eventos a mano</h2>
            <div className="flex gap-2">
              <input
                list="dev-items"
                value={pick}
                onChange={(e) => setPick(e.target.value)}
                placeholder="Ítem (nombre)…"
                className="min-w-0 flex-1 rounded-lg border border-line bg-bg px-2 py-1.5"
                data-testid="dev-item"
              />
              <datalist id="dev-items">
                {itemOptions.map((i) => (
                  <option key={i.id} value={i.name} />
                ))}
              </datalist>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                className={btn}
                disabled={!pickedId}
                onClick={() => act({ kind: 'meBuys', itemId: pickedId })}
                data-testid="dev-me-buys"
              >
                Yo compro
              </button>
              <button
                type="button"
                className={btn}
                disabled={!pickedId}
                onClick={() => act({ kind: 'meSells', itemId: pickedId })}
              >
                Yo vendo
              </button>
              <button
                type="button"
                className={btn}
                onClick={() => act({ kind: 'gold', delta: 500 })}
              >
                +500 oro
              </button>
              <button type="button" className={btn} onClick={() => act({ kind: 'meKills' })}>
                Mato
              </button>
              <button type="button" className={btn} onClick={() => act({ kind: 'meDies' })}>
                Muero
              </button>
              <button type="button" className={btn} onClick={() => act({ kind: 'meLevel' })}>
                Subo nivel
              </button>
            </div>
            <p className="text-dim">
              Yo ({st.me.champion}, nv {st.me.level}):{' '}
              {st.me.items.map(itemName).join(', ') || 'sin ítems'}
            </p>
            <ul className="flex flex-col gap-2">
              {st.enemies.map((e, i) => (
                <li
                  key={i}
                  className="rounded-lg border border-line p-2"
                  data-testid={`dev-enemy-${i}`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold">
                      {e.champion}{' '}
                      <span className="num text-dim">
                        nv {e.level} · {e.kills}/{e.deaths}
                      </span>
                    </span>
                    <span className="flex flex-wrap gap-1">
                      <button
                        type="button"
                        className={btn}
                        disabled={!pickedId}
                        onClick={() => act({ kind: 'enemyBuys', index: i, itemId: pickedId })}
                      >
                        Compra
                      </button>
                      <button
                        type="button"
                        className={btn}
                        disabled={!pickedId}
                        onClick={() => act({ kind: 'enemySells', index: i, itemId: pickedId })}
                      >
                        Vende
                      </button>
                      <button
                        type="button"
                        className={btn}
                        onClick={() => act({ kind: 'enemyKills', index: i })}
                      >
                        +kill
                      </button>
                      <button
                        type="button"
                        className={btn}
                        onClick={() => act({ kind: 'enemyDies', index: i })}
                      >
                        +muerte
                      </button>
                    </span>
                  </div>
                  <p className="mt-1 text-dim">{e.items.map(itemName).join(', ') || 'sin ítems'}</p>
                </li>
              ))}
            </ul>
          </section>
        )}

        <section className="flex flex-col gap-2" data-testid="dev-lcu">
          <div className="flex items-center justify-between">
            <h2 className="font-semibold">Cliente de LoL falso</h2>
            <button type="button" className={btn} onClick={() => void send({ action: 'lcuReset' })}>
              Reiniciar
            </button>
          </div>
          <p className="text-dim">
            Hechizos: D = {st.lcu.spells.d === 4 ? 'Destello' : st.lcu.spells.d} · F ={' '}
            {st.lcu.spells.f === 4 ? 'Destello' : st.lcu.spells.f} (ids)
          </p>
          <p className="text-dim">
            Runas: {st.lcu.perkPages.map((p) => `${p.name}${p.isActive ? ' ✓' : ''}`).join(' · ')}
          </p>
          <p className="text-dim">Item sets: {st.lcu.itemSets.itemSets?.length ?? 0}</p>
          <ul className="text-dim">
            {st.lcu.calls.slice(-6).map((c, i) => (
              <li key={i}>
                {c.method}: {c.summary}
              </li>
            ))}
          </ul>
        </section>

        <section className="flex flex-col gap-2">
          <h2 className="font-semibold">Editor del escenario (JSON)</h2>
          <textarea
            className="h-56 rounded-lg border border-line bg-bg p-2 font-mono text-xs"
            value={draft ?? st.json}
            onChange={(e) => setDraft(e.target.value)}
            spellCheck={false}
            data-testid="dev-json"
          />
          <div className="flex gap-2">
            <button
              type="button"
              className={btn}
              onClick={async () => {
                await send({ action: 'loadJson', json: draft ?? st.json });
                setDraft(null);
              }}
              data-testid="dev-apply"
            >
              Aplicar
            </button>
            <button type="button" className={btn} onClick={() => setDraft(null)}>
              Descartar
            </button>
          </div>
        </section>

        {error && (
          <p
            className="rounded-lg border border-bad p-2 text-bad"
            role="alert"
            data-testid="dev-error"
          >
            ✕ {error}
          </p>
        )}
      </aside>
      <iframe
        title="Nahizu Sensei"
        src="/"
        className="min-h-[60vh] flex-1 border-0 bg-bg"
        data-testid="dev-app"
      />
    </div>
  );
}

/** El panel solo se muestra en el simulador (`pnpm dev:mock` prende `NEXT_PUBLIC_SIM`); en la app instalada esta ruta no hace nada. */
export default function DevPage() {
  if (process.env.NEXT_PUBLIC_SIM !== '1')
    return (
      <main className="p-8 text-lg text-dim">
        Esta página es del simulador. Corré <code className="text-accent">pnpm dev:mock</code>.
      </main>
    );
  return <DevPanel />;
}
