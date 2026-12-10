'use client';

import { useCallback, useEffect, useState } from 'react';
import { isTauri } from './tauri';

/**
 * Elevación (UAC) en la app de escritorio de Windows. El juego corre elevado y Windows (UIPI) no deja que una app sin elevar reciba las teclas
 * globales con el juego en foco: el push-to-talk anda solo si Nahizu también está elevada. Acá se lee el estado y se pide relanzar como administrador.
 * Nunca se envía nada al juego: solo se cambia cómo se abre ESTA app.
 */
export interface ElevationStatus {
  /** Windows con la app de escritorio (en el navegador y en otros sistemas no aplica). */
  supported: boolean;
  elevated: boolean;
  gameRunning: boolean;
  /** `null` = no se pudo saber. */
  gameElevated: boolean | null;
  /** El juego está elevado y la app no: el push-to-talk no llega. */
  needsElevation: boolean;
  /** La preferencia «Iniciar como administrador» (marca los accesos directos). */
  runAsAdmin: boolean;
}

export const NO_ELEVATION: ElevationStatus = {
  supported: false,
  elevated: false,
  gameRunning: false,
  gameElevated: null,
  needsElevation: false,
  runAsAdmin: false,
};

export async function elevationStatus(): Promise<ElevationStatus> {
  if (!isTauri()) return NO_ELEVATION;
  try {
    const { invoke } = await import('@tauri-apps/api/core');
    return { ...NO_ELEVATION, ...(await invoke<Partial<ElevationStatus>>('elevation_status')) };
  } catch {
    return NO_ELEVATION;
  }
}

/** Pide a Windows relanzar la app como administrador. `ok: false` con `error` si el usuario cancela el permiso. La app se cierra sola si sale bien. */
export async function relaunchElevated(): Promise<{ ok: boolean; error?: string }> {
  if (!isTauri()) return { ok: false, error: 'Solo en la app de escritorio.' };
  try {
    const { invoke } = await import('@tauri-apps/api/core');
    await invoke('relaunch_elevated');
    return { ok: true };
  } catch (e) {
    const msg = String(e);
    return { ok: false, error: msg === 'cancelado' ? 'Cancelaste el permiso de Windows.' : msg };
  }
}

/** Guarda «Iniciar como administrador» y marca los accesos directos existentes. Devuelve cuántos actualizó (`null` si falló). */
export async function setRunAsAdmin(enabled: boolean): Promise<number | null> {
  if (!isTauri()) return null;
  try {
    const { invoke } = await import('@tauri-apps/api/core');
    return await invoke<number>('set_run_as_admin', { enabled });
  } catch {
    return null;
  }
}

/** Estado de la elevación, releído cada `pollMs` (el juego se abre y se cierra mientras la app está abierta). Con `enabled=false` no consulta. */
export function useElevation(
  enabled = true,
  pollMs = 5000,
): { status: ElevationStatus; refresh: () => void } {
  const [status, setStatus] = useState<ElevationStatus>(NO_ELEVATION);
  const refresh = useCallback(() => {
    void elevationStatus().then(setStatus);
  }, []);
  useEffect(() => {
    if (!enabled || !isTauri()) return;
    refresh();
    const t = setInterval(refresh, pollMs);
    return () => clearInterval(t);
  }, [enabled, pollMs, refresh]);
  return { status, refresh };
}
