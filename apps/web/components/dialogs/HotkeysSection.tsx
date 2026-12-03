'use client';

import { useExpiring } from '@/lib/noticeTiming';

import { useEffect, useState } from 'react';
import { accelFromEvent, isGlobalSafe, prettyAccel } from '@/lib/hotkeys';
import { isTauri } from '@/lib/tauri';
import {
  DEFAULT_HOTKEYS,
  readHotkeys,
  readPttSound,
  saveHotkeys,
  savePttSound,
  type Hotkeys,
} from '@/lib/usePushToTalk';

const LABEL: Record<keyof Hotkeys, string> = {
  ptt: 'Tecla para hablar (mantener apretada)',
  confirm: 'Confirmar el hechizo pendiente',
  discard: 'Descartar el pendiente',
};

/** Teclas de la voz (tecla para hablar, confirmar y descartar). En la app de escritorio son GLOBALES (valen con el juego en primer plano) y nunca le mandan nada al juego. */
export function HotkeysSection() {
  const [keys, setKeys] = useState<Hotkeys>(DEFAULT_HOTKEYS);
  const [capturing, setCapturing] = useState<keyof Hotkeys | null>(null);
  const { value: warn, set: setWarn, hover: warnHover } = useExpiring<string>();
  const [sound, setSound] = useState(true);
  useEffect(() => {
    setKeys(readHotkeys());
    setSound(readPttSound());
  }, []);
  useEffect(() => {
    if (!capturing) return;
    const on = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.code === 'Escape') return setCapturing(null);
      const accel = accelFromEvent(e); // `null` = solo un modificador: se espera la tecla
      if (!accel) return;
      // Una letra o un número solos, como atajo global, se bloquearían en todo Windows (también al escribir en el chat del juego).
      if (isTauri() && !isGlobalSafe(accel)) {
        setWarn(
          `«${prettyAccel(accel)}» sola se bloquearía en todo Windows, también en el chat del juego. Usá una tecla F (F8, F9…) o sumá Ctrl, Alt o Shift.`,
        );
        return;
      }
      setWarn(null);
      setKeys((k) => {
        const next = { ...k, [capturing]: accel };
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
            aria-label={`${LABEL[k]}: ${prettyAccel(keys[k])}. Tocá para cambiarla`}
            data-testid={`hotkey-${k}`}
          >
            {capturing === k ? 'Apretá una tecla…' : prettyAccel(keys[k])}
          </button>
        </div>
      ))}
      <label className="flex items-center gap-2">
        <input
          type="checkbox"
          checked={sound}
          onChange={(e) => {
            setSound(e.target.checked);
            savePttSound(e.target.checked);
          }}
          data-testid="ptt-sound"
        />
        Sonido corto al empezar y al terminar de escuchar
      </label>
      {warn && (
        <p className="text-xs text-bad" role="alert" data-testid="hotkey-warn" {...warnHover}>
          {warn}
        </p>
      )}
      <p className="text-xs text-dim">
        {isTauri()
          ? 'Estas teclas valen con el juego en primer plano (en «Sin bordes»): la app solo las reserva para ella, nunca le manda teclas ni clics al LoL. Esa tecla no llega al juego mientras la app esté abierta. '
          : 'En el navegador estas teclas valen con la ventana enfocada; en la app de escritorio son globales. '}
        Esc cancela. Solo se graba tu micrófono mientras mantenés apretada la tecla para hablar;
        nada del sistema ni de Discord.
      </p>
    </fieldset>
  );
}
