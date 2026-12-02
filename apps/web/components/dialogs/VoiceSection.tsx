'use client';

import { VOICE_EVENTS, VOICE_EVENT_LABEL } from '@lolcoach/shared';
import { useVoice } from '@/components/ui/VoiceProvider';

/** Avisos por voz: activar, elegir la voz, volumen, velocidad, qué eventos hablan y probar. */
export function VoiceSection() {
  const { settings, set, voices, supported, test } = useVoice();
  if (!supported)
    return (
      <p
        className="rounded-lg border border-line bg-raised p-3 text-sm text-dim"
        data-testid="voice-unsupported"
      >
        Este navegador no tiene síntesis de voz: los avisos hablados no están disponibles.
      </p>
    );
  return (
    <section
      className="flex flex-col gap-3 rounded-lg border border-line bg-raised p-3 text-sm"
      data-testid="voice-section"
    >
      <label className="flex items-start gap-3">
        <input
          type="checkbox"
          checked={settings.enabled}
          onChange={(e) => set({ enabled: e.target.checked })}
          className="mt-0.5"
          data-testid="voice-toggle"
        />
        <span>
          <span className="font-semibold">Avisos por voz</span>
          <span className="block text-xs text-dim">
            La app te habla cuando pasa algo importante, para no tener que mirar el segundo monitor.
            Apagado por defecto; se guarda en este dispositivo.
          </span>
        </span>
      </label>
      {settings.enabled && (
        <div className="flex flex-col gap-3">
          <label className="flex flex-col gap-1 text-xs text-dim">
            Voz
            <select
              value={settings.voice}
              onChange={(e) => set({ voice: e.target.value })}
              className="rounded-lg border border-line bg-bg px-2 py-1.5 text-ink"
              data-testid="voice-select"
            >
              <option value="">Automática (la mejor en español)</option>
              {voices.map((v) => (
                <option key={v.voiceURI} value={v.voiceURI}>
                  {v.name} · {v.lang}
                </option>
              ))}
            </select>
            {voices.length === 0 && (
              <span>
                No encuentro voces en español en este dispositivo: se usará la del sistema.
              </span>
            )}
          </label>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="flex flex-col gap-1 text-xs text-dim">
              Volumen ({Math.round(settings.volume * 100)} %)
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={settings.volume}
                onChange={(e) => set({ volume: Number(e.target.value) })}
              />
            </label>
            <label className="flex flex-col gap-1 text-xs text-dim">
              Velocidad (×{settings.rate.toFixed(2)})
              <input
                type="range"
                min={0.6}
                max={1.6}
                step={0.05}
                value={settings.rate}
                onChange={(e) => set({ rate: Number(e.target.value) })}
              />
            </label>
          </div>
          <fieldset className="flex flex-col gap-1.5">
            <legend className="mb-1 text-xs text-dim">Qué avisos hablan</legend>
            {VOICE_EVENTS.map((e) => (
              <label key={e} className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={settings.events[e] !== false}
                  onChange={(ev) => set({ events: { ...settings.events, [e]: ev.target.checked } })}
                />
                {VOICE_EVENT_LABEL[e]}
              </label>
            ))}
          </fieldset>
          <button
            type="button"
            onClick={test}
            className="self-start rounded-lg border border-line px-3 py-1.5 text-sm font-semibold hover:border-accent"
            data-testid="voice-test"
          >
            Probar la voz
          </button>
        </div>
      )}
    </section>
  );
}
