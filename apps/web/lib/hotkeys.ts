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

/** Por qué una tecla choca con el LoL o con Windows (solo aviso; el mismo criterio que `hotkeys.rs`). `null` si no choca. */
export function lolClash(accel: string): string | null {
  const fixed: Record<string, string> = {
    F1: 'el LoL usa F1–F5 para elegir aliados',
    F2: 'el LoL usa F1–F5 para elegir aliados',
    F3: 'el LoL usa F1–F5 para elegir aliados',
    F4: 'el LoL usa F1–F5 para elegir aliados',
    F5: 'el LoL usa F1–F5 para elegir aliados',
    Tab: 'el LoL usa Tab para el marcador',
    Escape: 'el LoL usa Esc para el menú',
    Enter: 'el LoL usa Enter para el chat',
    F12: 'F12 suele ser captura de Steam/GeForce y herramientas de desarrollo',
  };
  if (fixed[accel]) return fixed[accel];
  if (/^Ctrl\+(Key[QWER]|Digit[1-4])$/i.test(accel))
    return 'el LoL usa Ctrl+Q/W/E/R y Ctrl+1–4 para subir habilidades';
  return null;
}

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
    // Migración: F1 fue la tecla para hablar por defecto, pero en el LoL elige al aliado: pasa a la de ahora.
    if (k === 'ptt' && v === 'F1') continue;
    out[k] = v;
  }
  return out;
}
