'use client';

import { useCallback, useRef } from 'react';

/** Un tono corto (WebAudio, sin archivos) para avisar que cambió la recomendación. Solo suena si el usuario lo activó (apagado por defecto). */
export function useChime(): () => void {
  const ctx = useRef<AudioContext | null>(null);
  return useCallback(() => {
    try {
      const Ctor =
        window.AudioContext ??
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return;
      ctx.current ??= new Ctor();
      const c = ctx.current;
      void c.resume();
      const osc = c.createOscillator();
      const gain = c.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(660, c.currentTime);
      osc.frequency.exponentialRampToValueAtTime(880, c.currentTime + 0.12);
      gain.gain.setValueAtTime(0.0001, c.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.12, c.currentTime + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + 0.25);
      osc.connect(gain).connect(c.destination);
      osc.start();
      osc.stop(c.currentTime + 0.27);
    } catch {
      /* sin audio: no pasa nada */
    }
  }, []);
}
