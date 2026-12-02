/** Puentes con la app de escritorio (Tauri). En el navegador (`pnpm dev`) todo esto no existe y se ignora. */
export const isTauri = (): boolean =>
  typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;

export interface AvailableUpdate {
  version: string;
  notes: string | null;
  install: (onProgress?: (pct: number | null) => void) => Promise<void>;
}

/** Busca una versión nueva en el repo público de releases. `null` si no hay (o si no estamos en la app de escritorio). Nunca lanza. */
export async function checkForUpdate(): Promise<AvailableUpdate | null> {
  if (!isTauri()) return null;
  try {
    const { check } = await import('@tauri-apps/plugin-updater');
    const update = await check();
    if (!update) return null;
    return {
      version: update.version,
      notes: update.body ?? null,
      install: async (onProgress) => {
        let total = 0;
        let done = 0;
        await update.downloadAndInstall((e) => {
          if (e.event === 'Started') total = e.data.contentLength ?? 0;
          else if (e.event === 'Progress') {
            done += e.data.chunkLength;
            onProgress?.(total > 0 ? Math.min(100, Math.round((done / total) * 100)) : null);
          }
        });
        const { relaunch } = await import('@tauri-apps/plugin-process');
        await relaunch();
      },
    };
  } catch {
    return null;
  }
}

export async function appVersion(): Promise<string | null> {
  if (!isTauri()) return null;
  try {
    const { getVersion } = await import('@tauri-apps/api/app');
    return await getVersion();
  } catch {
    return null;
  }
}
