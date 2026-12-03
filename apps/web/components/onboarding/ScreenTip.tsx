'use client';

import type { Settings } from '@lolcoach/shared';
import { putSettings } from '@/lib/putSettings';

const TIPS: Record<string, string> = {
  lobby:
    'Acá ves tu perfil y tus últimas partidas. Cuando entres a la selección de campeón, las runas aparecen listas.',
  champ_select:
    'Tocá «Importar todo» para pasar runas, hechizos y build al cliente. Vos decidís qué elegir.',
  in_game: 'Lo primero que ves es qué comprar. Todo lo demás está en las pestañas de abajo.',
  post_game: 'Mirá los 3 puntos para la próxima partida. Si querés, compartí la tarjeta.',
};

/** Burbuja de ayuda de la primera vez que aparece cada pantalla: una sola, se cierra con un click y no vuelve (`tipsSeen`). */
export function ScreenTip({ view, settings }: { view: string; settings: Settings | null }) {
  const text = TIPS[view];
  if (!text || !settings || !settings.onboarded) return null;
  if (settings.tipsSeen.includes('*') || settings.tipsSeen.includes(view)) return null;
  return (
    <button
      type="button"
      onClick={() => void putSettings({ tipsSeen: [...settings.tipsSeen, view] })}
      className="toast-in fixed bottom-4 left-1/2 z-[70] flex max-w-md -translate-x-1/2 items-start gap-3 rounded-xl border border-accent/50 bg-raised px-4 py-3 text-left text-sm shadow-2xl"
      data-testid="screen-tip"
      data-view={view}
      aria-label="Entendido, cerrar la ayuda"
    >
      <span aria-hidden className="text-accent">
        💡
      </span>
      <span>
        {text}
        <span className="mt-1 block text-xs text-dim">Tocá para cerrar</span>
      </span>
    </button>
  );
}
