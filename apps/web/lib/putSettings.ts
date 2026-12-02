import type { Settings } from '@lolcoach/shared';
import { SERVER_URL } from '@/lib/config';

/** Guarda un setting en el server; devuelve el motivo si no se pudo (un fallo —por ejemplo CORS— no debe pasar en silencio). */
export async function putSettings(patch: Partial<Settings>): Promise<string | null> {
  try {
    const res = await fetch(`${SERVER_URL}/api/settings`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    });
    return res.ok ? null : 'No se pudo guardar el cambio. Probá de nuevo.';
  } catch {
    return 'No pude hablar con la app local para guardar el cambio. Revisá que siga abierta.';
  }
}
