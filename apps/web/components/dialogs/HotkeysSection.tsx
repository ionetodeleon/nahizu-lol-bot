'use client';

import { useEffect, useState } from 'react';
import { DEFAULT_HOTKEYS, readHotkeys, saveHotkeys, type Hotkeys } from '@/lib/usePushToTalk';

const LABEL: Record<keyof Hotkeys, string> = {
  ptt: 'Tecla para hablar (mantener apretada)',
  confirm: 'Confirmar el hechizo pendiente',
  discard: 'Descartar el pendiente',
};
const pretty = (code: string) => code.replace(/^Key/, '').replace(/^Digit/, '');

/** Teclas de la voz (tecla para hablar, confirmar y descartar). Hoy valen con la ventana de la app enfocada; la tecla global llega con los atajos globales de Tauri. */
export function HotkeysSection() {
  const [keys, setKeys] = useState<Hotkeys>(DEFAULT_HOTKEYS);
  const [capturing, setCapturing] = useState<keyof Hotkeys | null>(null);
  useEffect(() => setKeys(readHotkeys()), []);
  useEffect(() => {
    if (!capturing) return;
    const on = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.code === 'Escape') return setCapturing(null);
      setKeys((k) => {
        const next = { ...k, [capturing]: e.code };
        saveHotkeys(next);
        return next;
      });
      setCapturing(null);
    };
    window.addEventListener('keydown', on, true);
    return () => window.removeEventListener('keydown', on, true);
  }, [capturing]);
  return (
    <fieldset
      className="flex flex-col gap-2 rounded-lg border border-line bg-raised p-3 text-sm"
      data-testid="hotkeys-section"
    >
      <legend className="px-1 text-xs font-semibold uppercase tracking-[0.14em] text-dim">
        Teclas de voz
      </legend>
      {(Object.keys(LABEL) as Array<keyof Hotkeys>).map((k) => (
        <div key={k} className="flex items-center justify-between gap-3">
          <span>{LABEL[k]}</span>
          <button
            type="button"
            onClick={() => setCapturing(capturing === k ? null : k)}
            className={`min-w-20 rounded-lg border px-3 py-1 font-mono ${capturing === k ? 'border-accent text-accent' : 'border-line'}`}
            aria-label={`${LABEL[k]}: ${pretty(keys[k])}. Tocá para cambiarla`}
            data-testid={`hotkey-${k}`}
          >
            {capturing === k ? 'Apretá una tecla…' : pretty(keys[k])}
          </button>
        </div>
      ))}
      <p className="text-xs text-dim">
        Esc cancela. Solo se graba tu micrófono mientras mantenés apretada la tecla para hablar;
        nada del sistema ni de Discord.
      </p>
    </fieldset>
  );
}
