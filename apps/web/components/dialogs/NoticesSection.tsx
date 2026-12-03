'use client';

import {
  NOTICE_KINDS,
  NOTICE_KIND_LIST,
  NOTICE_MODES,
  NOTICE_MODE_LABEL,
  PRIORITY_LABEL,
  type NoticeKind,
  type NoticeMode,
} from '@lolcoach/shared';
import { useVoice } from '@/components/ui/VoiceProvider';

/** Presupuesto de avisos (v4-3): cómo se avisa cada tipo (pantalla, voz, ambos o apagado) y cada cuánto puede hablar la app. */
export function NoticesSection() {
  const { settings, set } = useVoice();
  const modeOf = (k: NoticeKind): NoticeMode =>
    (settings.modes[k] as NoticeMode | undefined) ??
    (settings.events[k] === false ? 'off' : NOTICE_KINDS[k].mode);
  return (
    <fieldset
      className="flex flex-col gap-3 rounded-lg border border-line bg-raised p-3 text-sm"
      data-testid="notices-section"
    >
      <legend className="px-1 font-semibold">Avisos: cuánto y cómo</legend>
      <p className="text-xs text-dim">
        Se muestra un solo aviso a la vez y se habla uno cada pocos segundos, lo más importante
        primero. En una pelea solo pasa lo crítico. Lo de poca importancia se agrupa o se descarta
        si quedó viejo.
      </p>
      <label className="flex flex-col gap-1 text-xs text-dim">
        Mínimo entre dos avisos de voz ({settings.gapSec} s)
        <input
          type="range"
          min={3}
          max={30}
          step={1}
          value={settings.gapSec}
          onChange={(e) => set({ gapSec: Number(e.target.value) })}
          data-testid="notice-gap"
        />
      </label>
      <label className="flex flex-col gap-1 text-xs text-dim">
        Cuánto dura un aviso en pantalla ({settings.noticeSec} s)
        <input
          type="range"
          min={1}
          max={15}
          step={1}
          value={settings.noticeSec}
          onChange={(e) => set({ noticeSec: Number(e.target.value) })}
          data-testid="notice-duration"
        />
        <span>Pasá el mouse por encima para frenarlo; tocá el aviso o la ✕ para cerrarlo.</span>
      </label>
      <ul className="flex flex-col gap-1.5">
        {NOTICE_KIND_LIST.map((k) => (
          <li key={k} className="flex flex-wrap items-center justify-between gap-2">
            <span>
              {NOTICE_KINDS[k].label}{' '}
              <span className="text-xs text-dim">· {PRIORITY_LABEL[NOTICE_KINDS[k].priority]}</span>
            </span>
            <select
              value={modeOf(k)}
              onChange={(e) =>
                set({ modes: { ...settings.modes, [k]: e.target.value as NoticeMode } })
              }
              data-testid={`notice-mode-${k}`}
              className="rounded-lg border border-line bg-bg px-2 py-1 text-ink"
              aria-label={NOTICE_KINDS[k].label}
            >
              {NOTICE_MODES.map((m) => (
                <option key={m} value={m}>
                  {NOTICE_MODE_LABEL[m]}
                </option>
              ))}
            </select>
          </li>
        ))}
      </ul>
      {!settings.enabled && (
        <p className="text-xs text-dim">
          La voz está apagada: «Pantalla y voz» se queda en pantalla y «Solo voz» no avisa.
        </p>
      )}
    </fieldset>
  );
}
