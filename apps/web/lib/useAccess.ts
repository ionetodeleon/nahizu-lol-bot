'use client';

import { useCallback, useEffect, useState } from 'react';
import { SERVER_URL } from './config';

export interface AccessStatus {
  mode: 'proxy' | 'local';
  signedIn: boolean;
  name: string | null;
  proxyUrl: string;
  appVersion?: string | null;
  minVersion?: string | null;
  /** La app instalada es más vieja que la mínima del proxy: hay que actualizar para seguir. */
  blocked?: boolean;
  /** Por qué se cerró la sesión (código inválido, vencido…): la pantalla de bienvenida lo muestra. */
  notice?: string | null;
}

/** Acceso al proxy compartido (código de invitación). En modo `local` no hace nada. */
export function useAccess(): {
  access: AccessStatus | null;
  refresh: () => Promise<void>;
  redeem: (code: string) => Promise<{ ok: boolean; message?: string }>;
  signOut: () => Promise<void>;
} {
  const [access, setAccess] = useState<AccessStatus | null>(null);
  const refresh = useCallback(async () => {
    try {
      const res = await fetch(`${SERVER_URL}/api/access`);
      if (res.ok) setAccess((await res.json()) as AccessStatus);
    } catch {
      /* el server todavía no está */
    }
  }, []);
  useEffect(() => {
    void refresh();
    const t = setInterval(() => void refresh(), 4000); // si el proxy rechaza el token, la app vuelve sola a pedir el código
    return () => clearInterval(t);
  }, [refresh]);
  const redeem = useCallback(
    async (code: string) => {
      try {
        const res = await fetch(`${SERVER_URL}/api/access/redeem`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ code }),
        });
        const body = (await res.json()) as { ok: boolean; message?: string };
        await refresh();
        return body;
      } catch {
        return { ok: false, message: 'No pude hablar con la app local. Probá de nuevo.' };
      }
    },
    [refresh],
  );
  const signOut = useCallback(async () => {
    await fetch(`${SERVER_URL}/api/access/logout`, { method: 'POST' }).catch(() => {});
    await refresh();
  }, [refresh]);
  return { access, refresh, redeem, signOut };
}
