'use client';

import { useMemo } from 'react';
import { DEFAULT_TILT, tiltAdvice, type Settings } from '@lolcoach/shared';
import { putSettings } from '@/lib/putSettings';
import { useProfile } from '@/lib/useProfile';
import { useToast } from '@/components/ui/Toast';

const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

/**
 * Anti-tilt: tarjeta tranquila con el resumen del día y una sugerencia breve cuando conviene cortar (3 derrotas seguidas, 4 de las últimas 5 o más de
 * 3 h jugando). Solo en el lobby y el champ select, NUNCA en partida. «Ignorar por hoy» la oculta hasta mañana; se apaga en Configuración.
 */
export function TiltBanner({ settings }: { settings: Settings | null }) {
  const { toast } = useToast();
  const { data } = useProfile(settings?.antiTilt !== false);
  const advice = useMemo(
    () =>
      data?.available
        ? tiltAdvice(data.matches, Date.now(), {
            rules: {
              losses: settings?.tiltLosses ?? DEFAULT_TILT.losses,
              hours: settings?.tiltHours ?? DEFAULT_TILT.hours,
            },
            lp: data.lpHistory,
          })
        : null,
    [data, settings?.tiltLosses, settings?.tiltHours],
  );
  if (settings?.antiTilt === false || !advice?.show || settings?.tiltIgnoredDay === today())
    return null;
  return (
    <section
      className="mx-3 mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-2xl border border-line bg-raised px-4 py-3 sm:mx-6"
      aria-label="Sugerencia de pausa"
      data-testid="tilt"
    >
      <div className="min-w-0 flex-1">
        <div className="num text-sm text-dim" data-testid="tilt-summary">
          {advice.summary}
        </div>
        <div className="text-base" data-testid="tilt-suggestion">
          {advice.suggestion}
        </div>
      </div>
      <button
        type="button"
        onClick={async () => {
          const err = await putSettings({ tiltIgnoredDay: today() });
          toast(err ? 'error' : 'info', err ?? 'Listo: no te lo muestro más hoy.');
        }}
        className="rounded-lg border border-line px-3 py-1.5 text-sm hover:border-accent"
        data-testid="tilt-ignore"
      >
        Ignorar por hoy
      </button>
    </section>
  );
}
