/**
 * Atajos: se guardan como «aceleradores» de texto (`F9`, `Ctrl+Space`, `Ctrl+IntlBackslash`, `Alt+KeyX`, `Mouse4`, `Ctrl+Alt`): modificadores
 * (en este orden: Ctrl, Alt, Shift, Meta) + el `code` de la tecla o el botón del mouse (lateral = `Mouse4`/`Mouse5`, rueda = `Mouse3`). Es el mismo texto
 * que entiende el motor de Rust (`hotkeys.rs`). CUALQUIER tecla o combinación vale: no hay lista de teclas permitidas. Funciones puras: se prueban
 * sin navegador.
 */

export interface Hotkeys {
  /** Mantené apretada para hablar. */
  ptt: string;
  /** Confirma el hechizo pendiente (pregunta). */
  confirm: string;
  /** Descarta el pendiente. */
  discard: string;
}

export type HotkeyName = keyof Hotkeys;
export const HOTKEY_NAMES: readonly HotkeyName[] = ['ptt', 'confirm', 'discard'];

/** Cómo se llama cada función en pantalla (y en los avisos de conflicto). */
export const HOTKEY_LABEL: Record<HotkeyName, string> = {
  ptt: 'Tecla para hablar (mantener apretada)',
  confirm: 'Confirmar el hechizo pendiente',
  discard: 'Descartar el pendiente',
};

/** Teclas F por defecto: no escriben nada en el chat del juego. Se puede elegir cualquier otra. */
export const DEFAULT_HOTKEYS: Hotkeys = { ptt: 'F9', confirm: 'F10', discard: 'F8' };

export interface KeyEventLike {
  code: string;
  ctrlKey: boolean;
  altKey: boolean;
  shiftKey: boolean;
  metaKey?: boolean;
}

export interface ModsLike {
  ctrlKey?: boolean;
  altKey?: boolean;
  shiftKey?: boolean;
  metaKey?: boolean;
}

const IS_MODIFIER_KEY = /^(Control|Shift|Alt|Meta|OS)(Left|Right)?$/;
const MOD_ORDER = ['Ctrl', 'Alt', 'Shift', 'Meta'] as const;

/** Modificadores de un evento, en el orden de siempre. */
function modsOf(e: ModsLike): string[] {
  return [
    e.ctrlKey && 'Ctrl',
    e.altKey && 'Alt',
    e.shiftKey && 'Shift',
    e.metaKey && 'Meta',
  ].filter(Boolean) as string[];
}

/** El acelerador de un evento de teclado (`null` si es solo un modificador). */
export function accelFromEvent(e: KeyEventLike): string | null {
  if (!e.code || IS_MODIFIER_KEY.test(e.code)) return null;
  return [...modsOf(e), e.code].join('+');
}

/** ¿Es la tecla de un modificador (Ctrl, Alt, Shift, Windows)? */
export const isModifierCode = (code: string): boolean => IS_MODIFIER_KEY.test(code);

/** El botón del mouse que se puede usar como atajo: rueda (`button` 1), lateral «atrás» (3) y «adelante» (4). Izquierdo y derecho, no (son los clics de la pantalla). */
export function accelFromMouse(button: number, mods: ModsLike = {}): string | null {
  const name = button === 1 ? 'Mouse3' : button === 3 ? 'Mouse4' : button === 4 ? 'Mouse5' : null;
  return name ? [...modsOf(mods), name].join('+') : null;
}

/** Solo modificadores («Ctrl + Alt»), para cuando se aprieta y suelta sin otra tecla. `null` si no hay ninguno. */
export function accelFromMods(mods: ModsLike): string | null {
  const m = modsOf(mods);
  return m.length ? m.join('+') : null;
}

const MOD_ALIAS: Record<string, (typeof MOD_ORDER)[number]> = {
  ctrl: 'Ctrl',
  control: 'Ctrl',
  cmdorctrl: 'Ctrl',
  commandorcontrol: 'Ctrl',
  alt: 'Alt',
  option: 'Alt',
  altgr: 'Alt',
  shift: 'Shift',
  meta: 'Meta',
  super: 'Meta',
  win: 'Meta',
  windows: 'Meta',
  cmd: 'Meta',
  command: 'Meta',
};

/** La forma única de un atajo (`shift+ctrl+KeyV` → `Ctrl+Shift+KeyV`): para saber si dos funciones usan la misma combinación. Lo que no se entiende queda igual. */
export function normalizeAccel(accel: string): string {
  const mods = new Set<string>();
  const keys: string[] = [];
  for (const raw of accel.split('+')) {
    const t = raw.trim();
    if (!t) continue;
    const m = MOD_ALIAS[t.toLowerCase()];
    if (m) mods.add(m);
    else keys.push(t);
  }
  return [...MOD_ORDER.filter((m) => mods.has(m)), ...keys].join('+');
}

export const sameAccel = (a: string, b: string): boolean => normalizeAccel(a) === normalizeAccel(b);

/** ¿Otra función ya usa esta combinación? Devuelve cuál (o `null`). `which` = la que se está cambiando. */
export function findConflict(keys: Hotkeys, which: HotkeyName, accel: string): HotkeyName | null {
  return HOTKEY_NAMES.find((k) => k !== which && sameAccel(keys[k], accel)) ?? null;
}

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
  const a = normalizeAccel(accel);
  if (fixed[a]) return fixed[a];
  if (/^Ctrl\+(Key[QWER]|Digit[1-4])$/i.test(a))
    return 'el LoL usa Ctrl+Q/W/E/R y Ctrl+1–4 para subir habilidades';
  return null;
}

/** Una letra, número o la barra espaciadora sola: vale, pero también se activa al escribir en el chat del juego (solo se avisa). */
export function isBareTypingKey(accel: string): boolean {
  return (
    !accel.includes('+') && /^(Key[A-Z]|Digit\d|Numpad\d|Space|Enter|Backspace|Tab)$/.test(accel)
  );
}

const PRETTY: Record<string, string> = {
  Space: 'Espacio',
  Enter: 'Enter',
  NumpadEnter: 'Enter (numérico)',
  Tab: 'Tab',
  Backspace: 'Retroceso',
  Escape: 'Esc',
  CapsLock: 'Bloq Mayús',
  Insert: 'Insert',
  Delete: 'Supr',
  Home: 'Inicio',
  End: 'Fin',
  PageUp: 'Re Pág',
  PageDown: 'Av Pág',
  ArrowLeft: '←',
  ArrowUp: '↑',
  ArrowRight: '→',
  ArrowDown: '↓',
  PrintScreen: 'Impr Pant',
  ScrollLock: 'Bloq Despl',
  Pause: 'Pausa',
  NumLock: 'Bloq Num',
  ContextMenu: 'Menú',
  Backquote: '`',
  Minus: '-',
  Equal: '=',
  BracketLeft: '[',
  BracketRight: ']',
  Backslash: '\\',
  Semicolon: ';',
  Quote: "'",
  Comma: ',',
  Period: '.',
  Slash: '/',
  IntlBackslash: '<',
  NumpadAdd: 'Num +',
  NumpadSubtract: 'Num -',
  NumpadMultiply: 'Num *',
  NumpadDivide: 'Num /',
  NumpadDecimal: 'Num .',
  Mouse3: 'Rueda del mouse',
  Mouse4: 'Mouse 4 (lateral atrás)',
  Mouse5: 'Mouse 5 (lateral adelante)',
  Meta: 'Windows',
};

/** Nombre legible: «F9», «Ctrl + Espacio», «Ctrl + <», «Mouse 4 (lateral atrás)». */
export function prettyAccel(accel: string): string {
  return normalizeAccel(accel)
    .split('+')
    .map((p) => {
      if (PRETTY[p]) return PRETTY[p];
      if (/^Numpad\d$/.test(p)) return `Num ${p.slice(6)}`;
      return p.replace(/^Key/, '').replace(/^Digit/, '');
    })
    .join(' + ');
}

/**
 * Los atajos guardados ya saneados. Cualquier tecla vale; solo se corrige lo que ya no tiene sentido: dos funciones con la misma combinación (la
 * segunda vuelve a la suya por defecto) y la migración de F1 (que en el LoL elige al aliado).
 */
export function effectiveHotkeys(saved: Partial<Hotkeys>): Hotkeys {
  const out: Hotkeys = { ...DEFAULT_HOTKEYS };
  const taken: string[] = [];
  for (const k of HOTKEY_NAMES) {
    const v = saved[k];
    let pick = DEFAULT_HOTKEYS[k];
    if (typeof v === 'string' && v.trim()) {
      const n = normalizeAccel(v);
      // Migración: F1 fue la tecla para hablar por defecto, pero en el LoL elige al aliado: pasa a la de ahora.
      if (!(k === 'ptt' && n === 'F1') && !taken.includes(n)) pick = n;
    }
    out[k] = pick;
    taken.push(normalizeAccel(pick));
  }
  return out;
}
