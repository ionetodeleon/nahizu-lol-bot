import { isTauri } from './tauri';

/**
 * Atajos GLOBALES de la app de escritorio (plugin `global-shortcut` de Tauri): funcionan con el juego en primer plano (en «Sin bordes»).
 * Solo registran teclas en el sistema para ESTA app: nunca envían teclas ni clics al juego (regla de Riot).
 * Cada atajo avisa al apretarse y al soltarse (mantener para hablar). Si una tecla no se puede registrar (otra app la usa), se informa.
 */
export interface GlobalHandle {
  dispose: () => void;
}

export async function registerGlobalHotkeys(
  accels: readonly string[],
  onDown: (accel: string) => void,
  onUp: (accel: string) => void,
  onFail: (accel: string, error: string) => void,
): Promise<GlobalHandle> {
  const done: string[] = [];
  let disposed = false;
  if (!isTauri()) return { dispose: () => {} };
  const gs = await import('@tauri-apps/plugin-global-shortcut');
  const down = new Set<string>();
  for (const accel of new Set(accels)) {
    try {
      await gs.register(accel, (event) => {
        // Windows repite el aviso mientras se mantiene apretada: solo cuenta el primero. Soltar libera.
        if (event.state === 'Pressed') {
          if (down.has(accel)) return;
          down.add(accel);
          onDown(accel);
        } else {
          if (!down.delete(accel)) return;
          onUp(accel);
        }
      });
      done.push(accel);
    } catch (err) {
      onFail(accel, err instanceof Error ? err.message : String(err));
    }
  }
  return {
    dispose: () => {
      if (disposed) return;
      disposed = true;
      for (const a of done) void gs.unregister(a).catch(() => {});
      // Si seguía apretada al desregistrar, se da por soltada.
      for (const a of down) onUp(a);
    },
  };
}
