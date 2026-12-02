'use client';

import { useVoice } from './VoiceProvider';

/** Si el navegador bloquea el audio hasta que se toque algo, pide un click (no falla en silencio). */
export function VoiceUnlock() {
  const { blocked, settings, unlock } = useVoice();
  if (!blocked || !settings.enabled) return null;
  return (
    <button
      type="button"
      onClick={unlock}
      className="mx-auto my-1 rounded-full border border-accent/60 bg-accent/10 px-4 py-1.5 text-sm font-semibold text-accent"
      data-testid="voice-unlock"
    >
      🔇 Tocá acá para activar los avisos por voz
    </button>
  );
}
