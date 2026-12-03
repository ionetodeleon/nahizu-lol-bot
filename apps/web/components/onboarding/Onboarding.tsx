'use client';

import type { Settings } from '@lolcoach/shared';
import { useCallback, useEffect, useRef, useState } from 'react';
import { LanSection } from '@/components/dialogs/LanSection';
import { useVoice } from '@/components/ui/VoiceProvider';
import { SERVER_URL } from '@/lib/config';
import { putSettings } from '@/lib/putSettings';

const SLIDES = [
  {
    img: '/intro/champ-select.webp',
    title: 'Selección de campeón',
    text: 'Tocá «Importar todo» y las runas, los hechizos y la build quedan listos en el cliente. Vos elegís; yo recomiendo.',
  },
  {
    img: '/intro/en-partida.webp',
    title: 'Minuto 0',
    text: 'Lo primero que ves es qué comprar y qué habilidad subir. Los timers de dragón y barón van arriba.',
  },
  {
    img: '/intro/en-partida.webp',
    title: 'Volvés a base',
    text: '«Comprá ahora» te dice qué ítems entran con tu oro. Si el rival cambia, la recomendación también.',
  },
  {
    img: '/intro/post-partida.webp',
    title: 'Fin de la partida',
    text: 'Tres puntos concretos para la próxima y una tarjeta para compartir.',
  },
] as const;

type Step = 'demo' | 'setup';
type Where = 'monitor' | 'side' | 'phone';
type WindowMode = 'fullscreen' | 'windowed' | 'borderless' | null;

/** Cuánto dura cada pantalla de la demo (60 s en total). Se puede acortar para las pruebas. */
const slideMs = (): number => {
  try {
    const v = Number(localStorage.getItem('nahizu:introSlideMs'));
    return v >= 200 ? v : 15_000;
  } catch {
    return 15_000;
  }
};

/**
 * Introducción de primera vez (después del código) y desde Configuración → «Ver la introducción».
 * 1) Demo automática de 60 s, saltable. 2) Checklist de puesta a punto con detección donde se puede. 3) «Listo, entrá a una partida».
 */
export function Onboarding({
  settings,
  onFinish,
}: {
  settings: Settings | null;
  onFinish: () => void;
}) {
  const [step, setStep] = useState<Step>('demo');
  const [slide, setSlide] = useState(0);
  const [paused, setPaused] = useState(false);
  const ms = useRef(slideMs());

  // La demo avanza sola.
  useEffect(() => {
    if (step !== 'demo' || paused) return;
    const t = setTimeout(() => {
      if (slide >= SLIDES.length - 1) setStep('setup');
      else setSlide((s) => s + 1);
    }, ms.current);
    return () => clearTimeout(t);
  }, [step, slide, paused]);

  const finish = useCallback(async () => {
    await putSettings({ onboarded: true });
    onFinish();
  }, [onFinish]);

  return (
    <div
      className="fixed inset-0 z-[90] overflow-y-auto bg-bg/95 p-4 backdrop-blur-sm sm:p-8"
      role="dialog"
      aria-modal="true"
      aria-label="Introducción a Nahizu Sensei"
      data-testid="onboarding"
      data-step={step}
    >
      <div className="mx-auto flex max-w-3xl flex-col gap-5">
        <img src="/logo-horizontal.svg" alt="Nahizu Sensei" className="h-10 w-auto self-start" />
        {step === 'demo' ? (
          <Demo
            slide={slide}
            ms={ms.current}
            paused={paused}
            onPause={() => setPaused((p) => !p)}
            onPrev={() => setSlide((s) => Math.max(0, s - 1))}
            onNext={() => (slide >= SLIDES.length - 1 ? setStep('setup') : setSlide(slide + 1))}
            onSkip={() => setStep('setup')}
          />
        ) : (
          <Setup
            settings={settings}
            onFinish={() => void finish()}
            onBack={() => setStep('demo')}
          />
        )}
      </div>
    </div>
  );
}

function Demo({
  slide,
  ms,
  paused,
  onPause,
  onPrev,
  onNext,
  onSkip,
}: {
  slide: number;
  ms: number;
  paused: boolean;
  onPause: () => void;
  onPrev: () => void;
  onNext: () => void;
  onSkip: () => void;
}) {
  const s = SLIDES[slide]!;
  return (
    <section className="flex flex-col gap-4" data-testid="intro-demo">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Así te ayuda en una partida</h1>
        <p className="text-dim">Un minuto. Podés saltearlo cuando quieras.</p>
      </div>
      <div className="overflow-hidden rounded-xl border border-line bg-panel">
        <img
          src={s.img}
          alt={s.title}
          className="aspect-video w-full object-cover"
          data-testid="intro-slide-img"
        />
        <div className="p-4">
          <div
            className="text-xs font-semibold uppercase tracking-wide text-accent"
            data-testid="intro-slide-title"
          >
            {slide + 1} de {SLIDES.length} · {s.title}
          </div>
          <p className="mt-1 text-lg" data-testid="intro-slide-text">
            {s.text}
          </p>
        </div>
        <div className="h-1 bg-raised" aria-hidden>
          {/* `key` reinicia la barra en cada pantalla. */}
          <div
            key={`${slide}-${paused}`}
            className="h-full origin-left bg-accent"
            style={{ animation: paused ? 'none' : `intro-bar ${ms}ms linear forwards` }}
          />
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={onPrev}
          disabled={slide === 0}
          className="rounded-lg border border-line px-3 py-1.5 disabled:opacity-40"
        >
          ← Anterior
        </button>
        <button
          type="button"
          onClick={onPause}
          className="rounded-lg border border-line px-3 py-1.5"
          data-testid="intro-pause"
        >
          {paused ? '▶ Seguir' : '❚❚ Pausar'}
        </button>
        <button
          type="button"
          onClick={onNext}
          className="rounded-lg border border-line px-3 py-1.5"
          data-testid="intro-next"
        >
          Siguiente →
        </button>
        <button
          type="button"
          onClick={onSkip}
          className="ml-auto rounded-lg bg-accent px-4 py-1.5 font-semibold text-bg"
          data-testid="intro-skip"
        >
          Saltar
        </button>
      </div>
      <style>{`@keyframes intro-bar{from{transform:scaleX(0)}to{transform:scaleX(1)}}`}</style>
    </section>
  );
}

const WINDOW_TEXT: Record<'ok' | 'bad' | 'unknown', string> = {
  ok: 'Tu LoL está en «Sin bordes»: la app se ve al lado sin que el juego se minimice.',
  bad: 'Cambialo a «Sin bordes»: en LoL, Ajustes → Video → Modo de ventana → Sin bordes. Así podés mirar la app sin que el juego se minimice.',
  unknown:
    'No lo pude leer del cliente. Abrí LoL → Ajustes → Video → Modo de ventana y elegí «Sin bordes» para poder mirar la app sin que el juego se minimice.',
};

function Setup({
  settings,
  onFinish,
  onBack,
}: {
  settings: Settings | null;
  onFinish: () => void;
  onBack: () => void;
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
        <button type="button" onClick={onBack} className="rounded-lg border border-line px-3 py-2">
          ← Ver la demo
        </button>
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
