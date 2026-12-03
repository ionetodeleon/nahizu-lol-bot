/**
 * Atajos: se guardan como «aceleradores» (`F9`, `Ctrl+Shift+KeyV`): modificadores + el `code` de la tecla (el mismo texto que entiende el plugin
 * de atajos globales de Tauri). Funciones puras: se prueban sin navegador.
 */

export interface Hotkeys {
  /** Mantené apretada para hablar. */
  ptt: string;
  /** Confirma el hechizo pendiente (pregunta). */
  confirm: string;
  /** Descarta el pendiente. */
  discard: string;
}

/** Teclas F: no se escriben en el chat del juego ni en ningún lado, así que son seguras como atajo global. */
export const DEFAULT_HOTKEYS: Hotkeys = { ptt: 'F9', confirm: 'F10', discard: 'F8' };

interface KeyEventLike {
  code: string;
  ctrlKey: boolean;
  altKey: boolean;
  shiftKey: boolean;
  metaKey?: boolean;
}

const IS_MODIFIER_KEY = /^(Control|Shift|Alt|Meta|OS)(Left|Right)?$/;

/** El acelerador de un evento de teclado (`null` si es solo un modificador). */
export function accelFromEvent(e: KeyEventLike): string | null {
  if (!e.code || IS_MODIFIER_KEY.test(e.code)) return null;
  const mods = [e.ctrlKey && 'Ctrl', e.altKey && 'Alt', e.shiftKey && 'Shift'].filter(Boolean);
  return [...mods, e.code].join('+');
}

/** ¿Una letra o un número solos? Registrarlos como atajo GLOBAL bloquearía esa tecla en todo Windows (también al escribir en el chat del juego). */
export function isBareTypingKey(accel: string): boolean {
  return (
    !accel.includes('+') && /^(Key[A-Z]|Digit\d|Numpad\d|Space|Enter|Backspace|Tab)$/.test(accel)
  );
}

/** Un acelerador es seguro como atajo global si no es una tecla suelta de escribir. */
export const isGlobalSafe = (accel: string): boolean => !isBareTypingKey(accel);

/** «F9», «Ctrl + Shift + V». */
export function prettyAccel(accel: string): string {
  return accel
    .split('+')
    .map((p) => p.replace(/^Key/, '').replace(/^Digit/, ''))
    .join(' + ');
}

/** Los atajos guardados, saneados: en la app de escritorio una letra suelta no puede ser global (se vuelve a la tecla por defecto de ese atajo). */
export function effectiveHotkeys(saved: Partial<Hotkeys>, desktop: boolean): Hotkeys {
  const out: Hotkeys = { ...DEFAULT_HOTKEYS };
  for (const k of Object.keys(DEFAULT_HOTKEYS) as Array<keyof Hotkeys>) {
    const v = saved[k];
    if (typeof v !== 'string' || !v) continue;
    if (desktop && !isGlobalSafe(v)) continue;
    out[k] = v;
  }
  return out;
}
