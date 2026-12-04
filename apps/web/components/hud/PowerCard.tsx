'use client';

import { useEffect } from 'react';
import { WINDOW_LABEL, type PeakEvent, type PowerWindow } from '@lolcoach/shared';
import { useToast } from '@/components/ui/Toast';
import { useVoice } from '@/components/ui/VoiceProvider';
import { mmss } from '@/lib/format';

const STYLE = {
  trade: 'border-ok/60 bg-ok/10 text-ok',
  even: 'border-line bg-panel text-ink',
  safe: 'border-bad/60 bg-bad/10 text-bad',
} as const;

/** Ventana de poder contra el rival de línea: «Tradeá» / «Parejo» / «Jugá seguro», con el motivo y el próximo pico de cada uno. */
export function PowerCard({ window: w }: { window: PowerWindow | null }) {
  if (!w)
    return (
      <section
        className="rounded-xl border border-line bg-panel px-4 py-1.5 text-sm text-dim"
        aria-label="Ventana de poder"
        data-testid="power-card"
      >
        Ventana de poder: todavía no sé quién es tu rival de línea (la Live API no informa la
        posición).
      </section>
    );
  // Es el PRÓXIMO pico (no el nivel de hoy): se muestra el nivel actual al lado para que no parezca un dato equivocado.
  const peak = (p: PowerWindow['mine'], level: number) =>
    p
      ? `${p.text}${p.etaMin !== null ? ` ≈ min ${p.etaMin}` : ''}${p.text.startsWith('nivel') ? ` (hoy ${level})` : ''}`
      : 'ninguno';
  return (
    <section
      key={w.state}
      className={`swap-in flex flex-wrap items-center gap-x-5 gap-y-1 rounded-xl border px-4 py-1.5 ${STYLE[w.state]}`}
      aria-label="Ventana de poder"
      role="status"
      data-testid="power-card"
      data-state={w.state}
    >
      <span className="text-lg font-bold" data-testid="power-state">
        {WINDOW_LABEL[w.state]}
      </span>
      <span className="min-w-0 flex-1 text-base text-ink" data-testid="power-reason">
        {w.reason}
      </span>
      <span className="num text-sm text-dim" data-testid="power-peaks">
        Tu próximo pico: {peak(w.mine, w.myLevel)} · {w.opponent}: {peak(w.theirs, w.oppLevel)}
      </span>
    </section>
  );
}

const TONE = { bad: 'text-bad', good: 'text-ok', info: 'text-dim' } as const;

/** Línea de tiempo compacta con los picos de todos los jugadores (rojo = rival que te afecta, verde = aliado). Avisa sin spam. */
export function PeaksTimeline({
  events,
  fresh,
  teamPeak,
}: {
  events: readonly PeakEvent[];
  fresh: readonly PeakEvent[];
  teamPeak: boolean;
}) {
  const { toast } = useToast();
  const { say } = useVoice();
  const key = fresh.map((e) => `${e.player}:${e.text}`).join('|');
  useEffect(() => {
    // Solo los rojos (te afectan) avisan con un toast; lo demás queda en la línea de tiempo.
    const bad = fresh.filter((e) => e.tone === 'bad');
    if (bad.length > 0) toast('info', bad.map((e) => e.text).join(' · '));
    for (const e of bad)
      say({ event: 'peaks', key: `peak:${e.player}:${e.text}`, text: e.text, priority: 0 });
  }, [key]);
  if (events.length === 0 && !teamPeak) return null;
  return (
    <section
      className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-xl border border-line bg-panel px-4 py-2 text-sm"
      aria-label="Picos de poder"
      data-testid="peaks"
    >
      <span className="font-semibold text-dim">Picos</span>
      {teamPeak && (
        <span className="font-semibold text-ok" data-testid="team-peak">
          Tu equipo está en su pico: buscá objetivo.
        </span>
      )}
      {events.slice(0, 4).map((e, i) => (
        <span
          key={`${e.at}-${e.player}-${i}`}
          className={`num ${TONE[e.tone]}`}
          data-testid="peak-event"
        >
          {mmss(e.at)} · {e.text}
        </span>
      ))}
    </section>
  );
}
