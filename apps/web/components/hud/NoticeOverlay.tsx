'use client';

import { NOTICE_KINDS, PRIORITY_LABEL } from '@lolcoach/shared';
import { useVoice } from '@/components/ui/VoiceProvider';
import { count } from '@lolcoach/shared';

/**
 * El ÚNICO aviso visible de la partida (presupuesto de avisos, v4-3): el orquestador decide cuál, por prioridad, y se va solo.
 * Superpuesto: no mueve el layout. Lo mismo de la build queda siempre en la pestaña «Avisos» del dock.
 */
export function NoticeOverlay() {
  const { visible, dismiss, fight, holdNotice, releaseNotice } = useVoice();
  if (!visible && !fight) return null;
  const critical = visible?.priority === 2;
  return (
    <div
      className="pointer-events-none fixed right-4 top-16 z-[80] flex w-[28rem] max-w-[92vw] flex-col items-end gap-2"
      data-testid="hud-notices"
      data-fight={fight || undefined}
    >
      {fight && (
        <span
          className="rounded-full border border-bad/50 bg-bad/10 px-3 py-0.5 text-xs font-semibold text-bad"
          data-testid="fight-mode"
        >
          Pelea: solo avisos críticos
        </span>
      )}
      {visible && (
        <div
          role="status"
          data-testid="hud-notice"
          data-priority={PRIORITY_LABEL[visible.priority]}
          data-kind={visible.kind}
          onMouseEnter={holdNotice}
          onMouseLeave={releaseNotice}
          onClick={dismiss}
          className={`toast-in pointer-events-auto relative w-full rounded-xl border bg-raised p-3 pr-8 text-base shadow-2xl ${critical ? 'border-bad/60' : 'border-accent/40'}`}
        >
          <button
            type="button"
            onClick={dismiss}
            aria-label="Cerrar aviso"
            className="absolute right-2 top-1 text-dim hover:text-ink"
          >
            ✕
          </button>
          <div className="mb-0.5 text-xs font-semibold uppercase tracking-wide text-dim">
            {visible.kind === 'group'
              ? `${count(visible.count, 'aviso', 'avisos')}`
              : NOTICE_KINDS[visible.kind].label.split(' (')[0]}
          </div>
          {visible.text}
        </div>
      )}
    </div>
  );
}
