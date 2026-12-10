import { normalizeAccel, type Hotkeys } from './hotkeys';
import { isTauri } from './tauri';

/**
 * Atajos GLOBALES de la app de escritorio: los escucha RUST (un único conjunto: hablar, confirmar y descartar; comando `set_hotkeys`, con log en `hotkeys.log`) y avisa por el evento
 * `nahizu-hotkey` al apretar y al soltar (mantener para hablar). Funcionan con el juego en primer plano (en «Sin bordes»).
 * Solo registran teclas en el sistema para ESTA app: nunca envían teclas ni clics al juego (regla de Riot).
 * En Windows se escuchan con un gancho de bajo nivel (cualquier tecla, combinación o botón lateral del mouse; apretar y soltar). Si una tecla no se
 * puede escuchar, o la usa otro programa, se informa el motivo.
 */
export interface GlobalHandle {
  dispose: () => void;
}

/** Resultado del registro de una tecla (lo que devuelve Rust). */
export interface HotkeyRegistration {
  accel: string;
  ok: boolean;
  error: string | null;
  /** Por qué choca con una tecla del LoL (solo aviso). */
  clash: string | null;
  /** Se puede saber cuándo se suelta (si no, la voz usa el modo alternar). */
  hold: boolean;
  /** Otro programa también tiene reservada esta combinación («Esta tecla la usa otro programa, elegí otra»). */
  inUse?: boolean;
  /** La función que la usa (`ptt`, `confirm`, `discard`). */
  action?: string;
}

/** Lo último que registró Rust (para mostrarlo en Configuración). */
let lastRegistration: HotkeyRegistration[] = [];
export const readRegistration = (): HotkeyRegistration[] => lastRegistration;

/**
 * «Probar tecla»: espera hasta `ms` a que llegue UN aviso de esa tecla desde el sistema (la tecla ya está registrada por la voz).
 * `true` si llegó: el atajo global anda de punta a punta. En el navegador no hay atajos globales: devuelve `false`.
 */
export async function waitForHotkey(accel: string, ms = 8000): Promise<boolean> {
  if (!isTauri()) return false;
  const { listen } = await import('@tauri-apps/api/event');
  return new Promise<boolean>((resolve) => {
    let off: (() => void) | null = null;
    const finish = (v: boolean) => {
      off?.();
      resolve(v);
    };
    const timer = setTimeout(() => finish(false), ms);
    void listen<{ accel: string; state: string }>('nahizu-hotkey', ({ payload }) => {
      if (normalizeAccel(payload.accel) === normalizeAccel(accel) && payload.state === 'Pressed') {
        clearTimeout(timer);
        finish(true);
      }
    }).then((u) => {
      off = u;
    });
  });
}

/** Estado del motor de teclas en Rust (Configuración): versión, elevación, si el gancho se instaló y cuántas teclas crudas vio. */
export interface HotkeyStatus {
  version: string;
  elevated: boolean;
  hookOk: boolean;
  hookError: string | null;
  seen: number;
  hookCalls?: { keyboard: number; mouse: number };
  set: Hotkeys;
  active: { action: string; accel: string }[];
}

export async function hotkeyStatus(): Promise<HotkeyStatus | null> {
  if (!isTauri()) return null;
  try {
    const { invoke } = await import('@tauri-apps/api/core');
    return await invoke<HotkeyStatus>('hotkeys_status');
  } catch {
    return null;
  }
}

/** La última tecla CRUDA que vio el gancho (sea o no un atajo): «Probar teclado». */
export interface RawKey {
  code: string;
  down: boolean;
  injected: boolean;
  /** Quién la vio: el gancho de Windows o el sondeo del estado real del teclado. */
  source?: 'gancho' | 'sondeo';
}

/**
 * «Probar teclado»: enciende (60 s) el aviso de cada tecla cruda que ve el gancho y llama a `onKey`. Devuelve la función que lo apaga.
 * Solo se muestra en pantalla: Rust no la guarda ni la anota.
 */
export async function startRawKeyProbe(onKey: (k: RawKey) => void): Promise<() => void> {
  if (!isTauri()) return () => {};
  const { invoke } = await import('@tauri-apps/api/core');
  const { listen } = await import('@tauri-apps/api/event');
  const off = await listen<RawKey>('nahizu-rawkey', ({ payload }) => onKey(payload));
  await invoke('rawkey_probe', { enabled: true }).catch(() => {});
  return () => {
    off();
    void invoke('rawkey_probe', { enabled: false }).catch(() => {});
  };
}

/**
 * EL conjunto de teclas: se manda ENTERO a Rust (`set_hotkeys`) cada vez que cambia (y una vez al empezar), y Rust reemplaza todo lo anterior.
 * Si llegan varios cambios seguidos, las llamadas se encadenan: la última es la que queda.
 */
let syncChain: Promise<unknown> = Promise.resolve();
let lastSynced = '';
export function syncHotkeys(keys: Hotkeys): Promise<HotkeyRegistration[]> {
  if (!isTauri()) return Promise.resolve([]);
  const run = async (): Promise<HotkeyRegistration[]> => {
    lastSynced = JSON.stringify(keys);
    try {
      const { invoke } = await import('@tauri-apps/api/core');
      const res = await invoke<HotkeyRegistration[]>('set_hotkeys', {
        ptt: keys.ptt,
        confirm: keys.confirm,
        discard: keys.discard,
      });
      lastRegistration = res;
      window.dispatchEvent(new Event('nahizu:hotkey-registration'));
      return res;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      lastRegistration = (['ptt', 'confirm', 'discard'] as const).map((k) => ({
        accel: keys[k],
        action: k,
        ok: false,
        error: msg,
        clash: null,
        hold: false,
      }));
      window.dispatchEvent(new Event('nahizu:hotkey-registration'));
      return lastRegistration;
    }
  };
  const next = syncChain.then(run, run);
  syncChain = next;
  return next;
}

/** Hay un solo oyente de `nahizu-hotkey` para toda la app; cada pantalla se suscribe al bus (no registra nada en Rust). */
type Sub = {
  accels: Set<string>;
  onDown: (accel: string) => void;
  onUp: (accel: string) => void;
};
const subs = new Set<Sub>();
const pressed = new Set<string>();
let busStarted = false;
async function startBus(): Promise<void> {
  if (busStarted) return;
  busStarted = true;
  const { listen } = await import('@tauri-apps/api/event');
  await listen<{ accel: string; state: 'Pressed' | 'Released' }>('nahizu-hotkey', ({ payload }) => {
    const accel = normalizeAccel(payload.accel);
    // Windows repite el aviso mientras se mantiene apretada: solo cuenta el primero. Soltar libera.
    if (payload.state === 'Pressed') {
      if (pressed.has(accel)) return;
      pressed.add(accel);
      for (const s of subs) if (s.accels.has(accel)) s.onDown(payload.accel);
    } else {
      if (!pressed.delete(accel)) return;
      for (const s of subs) if (s.accels.has(accel)) s.onUp(payload.accel);
    }
  });
}

/** Cantidad de suscripciones vivas (para los tests). */
export const hotkeySubscribers = (): number => subs.size;

export function subscribeGlobalHotkeys(
  accels: readonly string[],
  onDown: (accel: string) => void,
  onUp: (accel: string) => void,
  onFail: (accel: string, error: string) => void,
  keys: Hotkeys,
): () => void {
  if (!isTauri()) return () => {};
  const sub: Sub = { accels: new Set(accels.map(normalizeAccel)), onDown, onUp };
  subs.add(sub);
  void startBus();
  // Rust ya tiene el conjunto guardado; igual se le manda el de la web (la fuente de la verdad del usuario) y se avisa de lo que no anda.
  const report = (res: HotkeyRegistration[]) => {
    if (!subs.has(sub)) return;
    for (const r of res)
      if (!r.ok && sub.accels.has(normalizeAccel(r.accel)))
        onFail(r.accel, r.error ?? 'No se pudo registrar.');
  };
  if (lastSynced === JSON.stringify(keys)) report(lastRegistration);
  else void syncHotkeys(keys).then(report);
  return () => {
    subs.delete(sub);
    // Si seguía apretada al cerrar, se da por soltada.
    for (const a of accels) if (pressed.has(normalizeAccel(a))) onUp(a);
  };
}
