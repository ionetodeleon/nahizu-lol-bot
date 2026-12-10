'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  OBJECTIVE_TIMERS,
  clock,
  objectiveBoard,
  objectiveWarnings,
  type LiveSnapshot,
} from '@lolcoach/shared';
import { useToast } from '@/components/ui/Toast';
import { useVoice } from '@/components/ui/VoiceProvider';

const SIDE: Record<'ally' | 'enemy', string> = { ally: 'Tu equipo', enemy: 'Rival' };

/** Camp de la jungla con timer MANUAL (un click cuando lo limpiás): no se deduce nada de los enemigos. */
function JungleTimers({ now }: { now: number }) {
  const [started, setStarted] = useState<Record<string, number>>({});
  return (
    <div className="flex flex-wrap items-center gap-2" data-testid="jungle-timers">
      <span className="text-sm text-dim">Mi jungla (click al limpiar):</span>
      {OBJECTIVE_TIMERS.jungleCamps.map((c) => {
        const at = started[c.id];
        const left = at === undefined ? null : Math.ceil(at + c.respawn - now);
        const active = left !== null && left > 0;
        return (
          <button
            key={c.id}
            type="button"
            onClick={() => setStarted((s) => ({ ...s, [c.id]: now }))}
            className={`num rounded-lg border px-2.5 py-1 text-sm ${
              active ? 'border-accent/60 text-accent' : 'border-line text-ink hover:border-accent'
            }`}
            aria-label={`${c.label}: ${active ? `vuelve en ${clock(left)}` : 'marcar como limpiado'}`}
            data-tip={
              active ? `${c.label} vuelve en ${clock(left)}` : `Marcar ${c.label} como limpiado`
            }
          >
            {c.label}
            {active ? ` ${clock(left)}` : ''}
          </button>
        );
      })}
    </div>
  );
}

/** Franja de objetivos: dragón (tipo y alma), larvas del Vacío, heraldo, barón e inhibidores caídos, con cuenta regresiva y aviso a los 60 s y 30 s. */
export function ObjectivesStrip({
  snapshot,
  compact = false,
}: {
  snapshot: LiveSnapshot;
  compact?: boolean;
}) {
  const { toast } = useToast();
  const { say } = useVoice();
  const board = useMemo(() => objectiveBoard(snapshot), [snapshot]);
  const prev = useRef<number | null>(null);
  const fired = useRef(new Set<string>());
  useEffect(() => {
    const before = prev.current ?? snapshot.gameTime;
    prev.current = snapshot.gameTime;
    if (snapshot.gameTime < before) fired.current.clear(); // nueva partida o retroceso (simulador)
    for (const w of objectiveWarnings(board, before, snapshot.gameTime)) {
      if (fired.current.has(w.key)) continue;
      fired.current.add(w.key);
      toast('info', w.text);
      say({ event: 'objectives', key: `obj:${w.key}`, text: w.text, priority: 2 });
    }
  }, [board, snapshot.gameTime, toast]);

  const me = snapshot.players.find((p) => p.isActive);
  const soul = board.dragons.soul;
  return (
    <section
      className={`flex rounded-xl border border-line bg-panel px-3 ${compact ? 'flex-row flex-wrap items-center gap-x-5 gap-y-1 py-1.5' : 'flex-col gap-1 py-2'}`}
      aria-label="Objetivos"
      data-testid="objectives"
    >
      <ul
        className={`flex flex-wrap items-center gap-x-5 gap-y-1 ${compact ? 'text-sm' : 'text-base'}`}
      >
        {board.rows
          .filter((r) => !(r.id === 'grubs' && r.state === 'gone')) // las larvas no vuelven: se ocultan
          .map((r) => (
            <li key={r.id} className="flex items-center gap-2" data-testid={`obj-${r.id}`}>
              <span className="font-semibold">{r.label}</span>
              <span
                className={`num ${
                  r.state === 'up'
                    ? 'font-semibold text-ok'
                    : r.state === 'gone'
                      ? 'text-dim'
                      : r.secondsLeft !== null && r.secondsLeft <= 60
                        ? 'font-semibold text-accent'
                        : 'text-dim'
                }`}
              >
                {r.state === 'up'
                  ? 'disponible'
                  : r.state === 'gone'
                    ? 'ya no vuelve'
                    : clock(r.secondsLeft ?? 0)}
              </span>
              {r.id === 'dragon' && r.detail && (
                <span className="text-sm text-dim" data-tip="Último dragón matado">
                  ({r.detail})
                </span>
              )}
            </li>
          ))}
        <li className="num flex items-center gap-2" data-testid="obj-souls">
          <span className="font-semibold">Dragones</span>
          <span data-tip="Dragones de tu equipo y del rival; el alma llega con 4">
            {board.dragons.ally}–{board.dragons.enemy}
          </span>
          {soul && (
            <span className={soul === 'ally' ? 'text-ok' : 'text-bad'}>
              alma: {SIDE[soul].toLowerCase()}
            </span>
          )}
          {!soul && Math.max(board.dragons.ally, board.dragons.enemy) === 3 && (
            <span className="text-accent">
              {board.dragons.ally === 3 ? 'tu equipo' : 'el rival'} está a 1 del alma
            </span>
          )}
        </li>
      </ul>
      {board.inhibs.length > 0 && (
        <ul className="flex flex-wrap gap-x-5 gap-y-1 text-sm" data-testid="obj-inhibs">
          {board.inhibs.map((i) => (
            <li key={i.id} className="num">
              <span className={i.side === 'ally' ? 'text-bad' : 'text-ok'}>
                Inhibidor {i.side === 'ally' ? 'tuyo caído' : 'rival caído'}
              </span>{' '}
              <span className="text-dim">vuelve en {clock(i.secondsLeft)}</span>
            </li>
          ))}
        </ul>
      )}
      {me?.position === 'jungle' && <JungleTimers now={snapshot.gameTime} />}
    </section>
  );
}
