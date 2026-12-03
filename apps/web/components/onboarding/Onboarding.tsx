'use client';

import type { Settings } from '@lolcoach/shared';
import { useEffect, useState } from 'react';
import { LanSection } from '@/components/dialogs/LanSection';
import { useVoice } from '@/components/ui/VoiceProvider';
import { SERVER_URL } from '@/lib/config';
import { putSettings } from '@/lib/putSettings';

type Where = 'monitor' | 'side' | 'phone';
type WindowMode = 'fullscreen' | 'windowed' | 'borderless' | null;

const WINDOW_TEXT: Record<'ok' | 'bad' | 'unknown', string> = {
  ok: 'Tu LoL está en «Sin bordes»: la app se ve al lado sin que el juego se minimice.',
  bad: 'Cambialo a «Sin bordes»: en LoL, Ajustes → Video → Modo de ventana → Sin bordes. Así podés mirar la app sin que el juego se minimice.',
  unknown:
    'No lo pude leer del cliente. Abrí LoL → Ajustes → Video → Modo de ventana y elegí «Sin bordes» para poder mirar la app sin que el juego se minimice.',
};

/** Checklist final del tour («Puesta a punto»): sin bordes, dónde mirar, Destello, preset y voz. */
export function SetupPanel({
  settings,
  onFinish,
}: {
  settings: Settings | null;
  onFinish: () => void;
}) {
  const voice = useVoice();
  const [mode, setMode] = useState<WindowMode>(null);
  const [where, setWhere] = useState<Where | null>(null);
  const hudPreset = settings?.hudPreset ?? 'simple';

  // Modo de ventana: se lee del cliente (si está abierto) y se vuelve a mirar cada 4 s mientras se configura.
  useEffect(() => {
    let alive = true;
    const read = async () => {
      try {
        const r = (await (await fetch(`${SERVER_URL}/api/setup/window-mode`)).json()) as {
          mode: WindowMode;
        };
        if (alive) setMode(r.mode);
      } catch {
        if (alive) setMode(null);
      }
    };
    void read();
    const t = setInterval(() => void read(), 4000);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, []);

  const windowState = mode === 'borderless' ? 'ok' : mode ? 'bad' : 'unknown';
  const put = (patch: Partial<Settings>) => void putSettings(patch);

  return (
    <section className="flex flex-col gap-4" data-testid="intro-setup">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Dejalo a tu gusto</h1>
        <p className="text-dim">
          Cinco cosas rápidas. Todo se puede cambiar después en Configuración.
        </p>
      </div>

      <Row id="window" done={windowState === 'ok'} title="LoL en modo sin bordes">
        <p data-testid="intro-window-text" data-state={windowState}>
          {WINDOW_TEXT[windowState]}
        </p>
        <p className="mt-2 text-sm text-dim" data-testid="intro-ptt-note">
          La tecla para hablar (F9) es global: anda con el juego en primer plano y suena un tono al
          empezar y al terminar. Con «Pantalla completa» exclusiva, la ventana de la app queda
          tapada (no ves el indicador «Escuchando…», aunque la tecla y el tono siguen andando): en
          «Sin bordes» sí.
        </p>
      </Row>

      <Row id="where" done={where !== null} title="¿Dónde vas a mirar la app?">
        <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Dónde ver la app">
          {(
            [
              ['monitor', 'En un segundo monitor'],
              ['side', 'En una ventana al costado'],
              ['phone', 'En el celular'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="radio"
              aria-checked={where === id}
              data-testid={`intro-where-${id}`}
              onClick={() => setWhere(id)}
              className={`rounded-lg border px-3 py-1.5 ${where === id ? 'border-accent text-accent' : 'border-line text-dim hover:text-ink'}`}
            >
              {label}
            </button>
          ))}
        </div>
        {where === 'monitor' && (
          <p className="mt-2 text-dim">
            Arrastrá esta ventana al otro monitor y dejala maximizada.
          </p>
        )}
        {where === 'side' && (
          <p className="mt-2 text-dim">
            Con LoL en «Sin bordes» (arriba), acomodá esta ventana a un costado de la pantalla.
          </p>
        )}
        {where === 'phone' && (
          <div className="mt-2">
            <LanSection enabled={settings?.lanAccess ?? false} />
          </div>
        )}
      </Row>

      <Row id="flash" done title="Tecla de Destello y auto-importar">
        <div className="flex flex-wrap items-center gap-3">
          <span>Mi Destello va en</span>
          {(['D', 'F'] as const).map((k) => (
            <button
              key={k}
              type="button"
              aria-pressed={(settings?.flashKey ?? 'D') === k}
              data-testid={`intro-flash-${k}`}
              onClick={() => put({ flashKey: k })}
              className={`num size-9 rounded-lg border font-semibold ${(settings?.flashKey ?? 'D') === k ? 'border-accent text-accent' : 'border-line text-dim'}`}
            >
              {k}
            </button>
          ))}
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={settings?.autoImport ?? false}
              onChange={(e) => put({ autoImport: e.target.checked })}
              data-testid="intro-auto-import"
            />
            Importar solo al bloquear campeón
          </label>
        </div>
      </Row>

      <Row id="hud" done title="Cuánta información querés en partida">
        <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Preset del HUD">
          {(
            [
              ['simple', 'Simple', 'Qué comprar, habilidad y objetivos'],
              ['full', 'Completo', 'Todo a la vista'],
            ] as const
          ).map(([id, label, help]) => (
            <button
              key={id}
              type="button"
              role="radio"
              aria-checked={hudPreset === id}
              data-testid={`intro-hud-${id}`}
              onClick={() => put({ hudPreset: id })}
              className={`rounded-lg border px-3 py-1.5 text-left ${hudPreset === id ? 'border-accent text-accent' : 'border-line text-dim hover:text-ink'}`}
            >
              <span className="font-semibold">{label}</span>
              <span className="block text-xs">{help}</span>
            </button>
          ))}
        </div>
      </Row>

      <Row id="voice" done title="Avisos por voz">
        {voice.supported ? (
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={voice.settings.enabled}
              onChange={(e) => voice.set({ enabled: e.target.checked })}
              data-testid="intro-voice"
            />
            Que la app me hable cuando pasa algo importante (uno cada pocos segundos, nunca en medio
            de una pelea)
          </label>
        ) : (
          <p className="text-dim">Este dispositivo no tiene voz: los avisos van en pantalla.</p>
        )}
      </Row>

      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={onFinish}
          className="rounded-lg bg-accent px-5 py-2.5 font-semibold text-bg"
          data-testid="intro-finish"
        >
          Listo, entrá a una partida
        </button>
      </div>
    </section>
  );
}

function Row({
  id,
  done,
  title,
  children,
}: {
  id: string;
  done: boolean;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <div
      className="flex gap-3 rounded-xl border border-line bg-panel p-4 text-sm"
      data-testid={`intro-row-${id}`}
      data-done={done}
    >
      <span
        aria-hidden
        className={`mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full border text-xs ${done ? 'border-ok bg-ok/20 text-ok' : 'border-line text-dim'}`}
      >
        {done ? '✓' : ''}
      </span>
      <div className="min-w-0 flex-1">
        <h2 className="mb-1 text-base font-semibold">{title}</h2>
        {children}
      </div>
    </div>
  );
}
