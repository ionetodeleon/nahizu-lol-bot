'use client';

import { WINDOW_LABEL } from '@lolcoach/shared';
import { useDuo } from '@/lib/useDuo';

const STYLE = { trade: 'text-ok', even: 'text-ink', safe: 'text-bad' } as const;

/** Tarjeta compacta de tu dúo: solo si está conectado y en MI misma partida (se detecta con los hashes de Riot ID). */
export function DuoCard() {
  const { friend, friendName, together } = useDuo();
  if (!together || !friend) return null;
  return (
    <section
      className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-xl border border-line bg-panel px-4 py-2.5 text-sm"
      aria-label="Tu dúo"
      data-testid="duo-card"
    >
      <span className="font-semibold">Dúo{friendName ? ` · ${friendName}` : ''}</span>
      <span>
        {friend.champion ?? '—'}
        {friend.level ? ` · nivel ${friend.level}` : ''}
      </span>
      {friend.nextItem && <span className="text-dim">próximo: {friend.nextItem}</span>}
      {friend.window && (
        <span className={`font-semibold ${STYLE[friend.window]}`} data-testid="duo-window">
          {WINDOW_LABEL[friend.window]}
        </span>
      )}
      {friend.runes.length > 0 && (
        <span className="text-xs text-dim">{friend.runes.join(' · ')}</span>
      )}
    </section>
  );
}
