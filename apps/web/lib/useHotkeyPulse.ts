'use client';

import { useEffect, useRef, useState } from 'react';
import { HOTKEY_NAMES, sameAccel, type HotkeyName, type Hotkeys } from './hotkeys';
import { defaultHotkeySource, type HotkeySource } from './usePushToTalk';

/** Cuánto queda prendido «Tecla detectada ✓» después de apretar. */
export const PULSE_MS = 3000;

export interface Pulse {
  /** Está apretada ahora. */
  down: boolean;
  /** Cuándo se apretó por última vez (ms; `null` = todavía no). */
  at: number | null;
}

export const EMPTY_PULSES: Record<HotkeyName, Pulse> = {
  ptt: { down: false, at: null },
  confirm: { down: false, at: null },
  discard: { down: false, at: null },
};

/** ¿Está prendido el indicador? Mientras está apretada, o durante `PULSE_MS` después. */
export const isLit = (p: Pulse, now: number): boolean =>
  p.down || (p.at !== null && now - p.at < PULSE_MS);

/** Aplica un aviso del sistema («apretada»/«soltada» de un acelerador) a los indicadores de las funciones que usan esa combinación. */
export function applyPulse(
  prev: Record<HotkeyName, Pulse>,
  keys: Hotkeys,
  accel: string,
  down: boolean,
  now: number,
): Record<HotkeyName, Pulse> {
  let changed = false;
  const next = { ...prev };
  for (const k of HOTKEY_NAMES) {
    if (accel !== '*' && !sameAccel(keys[k], accel)) continue;
    if (accel === '*' && !prev[k].down) continue;
    next[k] = down ? { down: true, at: now } : { ...prev[k], down: false };
    changed = true;
  }
  return changed ? next : prev;
}

/**
 * Indicador en vivo para Configuración → Voz: se prende al apretar cualquiera de los atajos (también con el simulador o sin entrar a una partida), y
 * deja ver al instante si la tecla llega. Usa la misma fuente de teclas que la voz (global en la app de escritorio, de la ventana en el navegador).
 */
export function useHotkeyPulse(keys: Hotkeys, source: HotkeySource = defaultHotkeySource()) {
  const [pulses, setPulses] = useState(EMPTY_PULSES);
  const [now, setNow] = useState(() => Date.now());
  const keysRef = useRef(keys);
  keysRef.current = keys;
  const sig = HOTKEY_NAMES.map((k) => keys[k]).join('|');
  useEffect(() => {
    setPulses(EMPTY_PULSES);
    return source.subscribe(
      (a) => {
        setNow(Date.now());
        setPulses((p) => applyPulse(p, keysRef.current, a, true, Date.now()));
      },
      (a) => setPulses((p) => applyPulse(p, keysRef.current, a, false, Date.now())),
      HOTKEY_NAMES.map((k) => keysRef.current[k]),
      undefined,
      [...HOTKEY_NAMES],
    );
  }, [source, sig]);
  // Reloj para apagar el indicador a los 3 s (solo corre mientras algo está prendido).
  const anyLit = HOTKEY_NAMES.some((k) => isLit(pulses[k], now));
  useEffect(() => {
    if (!anyLit) return;
    const t = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(t);
  }, [anyLit]);
  return { pulses, now };
}
