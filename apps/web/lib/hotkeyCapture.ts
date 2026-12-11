import {
  accelFromEvent,
  accelFromMods,
  accelFromMouse,
  isModifierCode,
  prettyAccel,
  type KeyEventLike,
  type ModsLike,
} from './hotkeys';

/**
 * Captura de un atajo «apretándolo» (Configuración → Voz). Funciones puras: la pantalla solo les pasa los eventos.
 * - Una tecla (con o sin modificadores) o un botón lateral/rueda del mouse (con o sin modificadores) cierra la captura al apretarse.
 * - Si solo se aprietan modificadores (Ctrl + Alt) y se sueltan todos, vale la combinación de modificadores.
 * - Esc solo cancela la captura (con un modificador, Ctrl+Esc, sí se puede usar).
 */
export type CaptureStep =
  | { kind: 'accel'; accel: string }
  | { kind: 'cancel' }
  | { kind: 'preview'; text: string }
  | { kind: 'none' };

const modsOnly = (e: ModsLike): ModsLike => ({
  ctrlKey: e.ctrlKey,
  altKey: e.altKey,
  shiftKey: e.shiftKey,
  metaKey: e.metaKey,
});

/** Lo que se muestra mientras se aprieta: «Ctrl + …» (modificadores ya apretados, esperando la tecla). */
export function capturePreview(e: ModsLike): string {
  const m = accelFromMods(modsOnly(e));
  return m ? `${prettyAccel(m)} + …` : 'Apretá la combinación…';
}

/** Se apretó una tecla. */
export function captureKeyDown(e: KeyEventLike): CaptureStep {
  if (e.code === 'Escape' && !e.ctrlKey && !e.altKey && !e.shiftKey && !e.metaKey)
    return { kind: 'cancel' };
  if (isModifierCode(e.code)) return { kind: 'preview', text: capturePreview(e) };
  const accel = accelFromEvent(e);
  return accel ? { kind: 'accel', accel } : { kind: 'none' };
}

/** Se apretó un botón del mouse (solo rueda y laterales; izquierdo y derecho son los clics de la pantalla). */
export function captureMouseDown(button: number, e: ModsLike): CaptureStep {
  const accel = accelFromMouse(button, modsOnly(e));
  return accel ? { kind: 'accel', accel } : { kind: 'none' };
}

/**
 * Se soltó una tecla. `peak` = los modificadores más numerosos que estuvieron apretados juntos en esta captura. Cuando ya no queda ninguno apretado y
 * nunca se apretó otra tecla, la combinación de modificadores es el atajo.
 */
export function captureKeyUp(e: KeyEventLike, peak: ModsLike): CaptureStep {
  if (!isModifierCode(e.code)) return { kind: 'none' };
  if (e.ctrlKey || e.altKey || e.shiftKey || e.metaKey)
    return { kind: 'preview', text: capturePreview(e) };
  const accel = accelFromMods(modsOnly(peak));
  return accel ? { kind: 'accel', accel } : { kind: 'none' };
}

/** El máximo de modificadores apretados a la vez (para el atajo de solo modificadores). */
export function mergePeak(peak: ModsLike, e: ModsLike): ModsLike {
  const count = (m: ModsLike) =>
    [m.ctrlKey, m.altKey, m.shiftKey, m.metaKey].filter(Boolean).length;
  return count(modsOnly(e)) >= count(peak) ? modsOnly(e) : peak;
}
