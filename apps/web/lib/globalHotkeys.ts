import { normalizeAccel } from './hotkeys';
import { isTauri } from './tauri';

/**
 * Atajos GLOBALES de la app de escritorio: los registra RUST (comando `register_hotkeys`, con log en `hotkeys.log`) y avisa por el evento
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

export async function registerGlobalHotkeys(
  owner: string,
  accels: readonly string[],
  onDown: (accel: string) => void,
  onUp: (accel: string) => void,
  onFail: (accel: string, error: string) => void,
  onResult?: (r: HotkeyRegistration[]) => void,
  labels: readonly string[] = [],
): Promise<GlobalHandle> {
  if (!isTauri()) return { dispose: () => {} };
  const { invoke } = await import('@tauri-apps/api/core');
  const { listen } = await import('@tauri-apps/api/event');
  const down = new Set<string>();
  const mine = new Set(accels.map(normalizeAccel));
  const unlisten = await listen<{ accel: string; state: 'Pressed' | 'Released' }>(
    'nahizu-hotkey',
    ({ payload }) => {
      if (!mine.has(normalizeAccel(payload.accel))) return;
      // Windows repite el aviso mientras se mantiene apretada: solo cuenta el primero. Soltar libera.
      if (payload.state === 'Pressed') {
        if (down.has(payload.accel)) return;
        down.add(payload.accel);
        onDown(payload.accel);
      } else {
        if (!down.delete(payload.accel)) return;
        onUp(payload.accel);
      }
    },
  );
  let disposed = false;
  try {
    const res = await invoke<HotkeyRegistration[]>('register_hotkeys', {
      owner,
      accels: [...accels],
      labels: [...labels],
    });
    lastRegistration = [...lastRegistration.filter((r) => !res.some((n) => n.accel === r.accel)), ...res];
    window.dispatchEvent(new Event('nahizu:hotkey-registration'));
    onResult?.(res);
    for (const r of res) if (!r.ok) onFail(r.accel, r.error ?? 'No se pudo registrar.');
  } catch (err) {
    for (const a of accels) onFail(a, err instanceof Error ? err.message : String(err));
  }
  return {
    dispose: () => {
      if (disposed) return;
      disposed = true;
      unlisten();
      void invoke('unregister_hotkeys', { owner }).catch(() => {});
      // Si seguía apretada al desregistrar, se da por soltada.
      for (const a of down) onUp(a);
    },
  };
}
