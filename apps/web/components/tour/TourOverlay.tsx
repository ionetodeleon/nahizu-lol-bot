'use client';

import { ElevationNotice } from '@/components/ElevationNotice';
import type { Settings } from '@lolcoach/shared';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { SetupPanel } from '@/components/onboarding/Onboarding';
import { placeCard, type Box } from '@/lib/tour/place';
import {
  currentStep,
  dismissShortEnd,
  nextStep,
  prevStep,
  progressOf,
  skipAll,
  skipChapter,
  startTour,
  triedIt,
  useTour,
} from '@/lib/tour/tourStore';
import { DEFAULT_HOTKEYS, readHotkeys } from '@/lib/usePushToTalk';
import { putSettings } from '@/lib/putSettings';

const PAD = 6;

/** Primer elemento visible (con tamaño) de la lista de selectores. */
function findTarget(selectors: string[] | undefined): HTMLElement | null {
  for (const sel of selectors ?? []) {
    for (const el of Array.from(document.querySelectorAll<HTMLElement>(sel))) {
      const r = el.getBoundingClientRect();
      if (r.width > 4 && r.height > 4) return el;
    }
  }
  return null;
}

const rectOf = (el: HTMLElement): Box => {
  const r = el.getBoundingClientRect();
  return { x: r.left, y: r.top, w: r.width, h: r.height };
};

/**
 * El tour: oscurece la app, resalta el elemento del paso (spotlight) y muestra una tarjeta con 1 o 2 líneas.
 * En los pasos «Probalo» el hueco del spotlight deja pasar los clics para que el usuario haga la acción de verdad.
 */
export function TourOverlay({ settings }: { settings: Settings | null }) {
  const { run } = useTour();
  const cur = currentStep(run);
  const [rect, setRect] = useState<Box | null>(null);
  const [vp, setVp] = useState({ w: 1280, h: 720 });
  const [card, setCard] = useState({ w: 360, h: 170 });
  const cardRef = useRef<HTMLDivElement>(null);
  const stepKey = run && cur ? `${run.gi}:${cur.step.id}` : '';
  const initial = useRef<{ preset?: string | undefined; flash?: string | undefined }>({});
  const found = useRef(false);

  // Cada paso: abrir la pestaña del dock que haga falta y esperar (hasta ~2 s) a que aparezca el elemento.
  useEffect(() => {
    if (!cur) return;
    found.current = false;
    setRect(null);
    initial.current = { preset: settings?.hudPreset, flash: settings?.flashKey };
    let tries = 0;
    const timer = setInterval(() => {
      tries++;
      if (cur.step.dock) {
        const tab = document.querySelector<HTMLElement>(
          `[data-testid="dock-tab-${cur.step.dock}"]`,
        );
        if (tab && tab.getAttribute('aria-selected') !== 'true') tab.click();
      }
      // Si el objetivo está en una pestaña de Configuración sin abrir, la abre.
      for (const sel of cur.step.target ?? []) {
        const hidden = document
          .querySelector<HTMLElement>(sel)
          ?.closest('[role="tabpanel"][hidden]');
        const tabId = hidden?.getAttribute('aria-labelledby');
        if (tabId) document.getElementById(tabId)?.click();
      }
      const el = findTarget(cur.step.target);
      if (el) {
        if (!found.current) {
          found.current = true;
          el.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' });
        }
        setRect(rectOf(el));
      } else if (found.current || tries > 20) {
        setRect(null);
      }
    }, 120);
    return () => clearInterval(timer);
  }, [stepKey]);

  useEffect(() => {
    const on = () => setVp({ w: window.innerWidth, h: window.innerHeight });
    on();
    window.addEventListener('resize', on);
    return () => window.removeEventListener('resize', on);
  }, []);

  useLayoutEffect(() => {
    const el = cardRef.current;
    if (el) setCard({ w: el.offsetWidth, h: el.offsetHeight });
  }, [stepKey, rect, vp]);

  // «Probalo»: F9 (tecla para hablar), preset y tecla de Destello se detectan solos; «Importar todo» lo avisa la app (ver page.tsx).
  const action = cur?.step.try?.action;
  useEffect(() => {
    if (action !== 'ptt') return;
    const ptt = readHotkeys().ptt ?? DEFAULT_HOTKEYS.ptt;
    const on = (e: KeyboardEvent) => {
      const code = e.code === ptt || e.key === ptt;
      if (!code) return;
      e.preventDefault();
      e.stopImmediatePropagation(); // en el tour no se abre el micrófono
      triedIt('ptt');
    };
    window.addEventListener('keydown', on, true);
    return () => window.removeEventListener('keydown', on, true);
  }, [action, stepKey]);
  useEffect(() => {
    if (action === 'preset' && settings && settings.hudPreset !== initial.current.preset)
      triedIt('preset');
    if (action === 'flash' && settings && settings.flashKey !== initial.current.flash)
      triedIt('flash');
  }, [action, settings?.hudPreset, settings?.flashKey]);

  // Teclado: ← → y Esc.
  useEffect(() => {
    if (!run) return;
    const on = (e: KeyboardEvent) => {
      if (cur?.step.panel) return;
      if (e.key === 'ArrowRight') nextStep();
      else if (e.key === 'ArrowLeft') prevStep();
      else if (e.key === 'Escape') skipAll();
    };
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }, [run, cur?.step.panel]);

  const finishSetup = useCallback(() => {
    nextStep();
  }, []);

  if (!run || !cur) return null;
  const { step, group } = cur;
  const p = progressOf(run);
  const interactive = !!step.try && !!rect;
  const tried = run.tried.includes(step.id);
  const hole: Box | null = rect
    ? {
        x: Math.max(0, rect.x - PAD),
        y: Math.max(0, rect.y - PAD),
        w: Math.min(vp.w, rect.w + PAD * 2),
        h: Math.min(vp.h, rect.h + PAD * 2),
      }
    : null;
  const pos = placeCard(hole, card, vp);
  const last = p.chapter === p.chapters - 1 && p.step === p.steps - 1;

  // Checklist final: pantalla completa con el panel de puesta a punto.
  if (step.panel === 'setup') {
    return (
      <div
        className="fixed inset-0 z-[95] overflow-y-auto bg-bg/95 p-4 backdrop-blur-sm sm:p-8"
        role="dialog"
        aria-modal="true"
        aria-label="Puesta a punto"
        data-testid="tour"
        data-step={step.id}
      >
        <div className="mx-auto flex max-w-3xl flex-col gap-4">
          <Progress run={run} />
          <SetupPanel settings={settings} onFinish={finishSetup} />
        </div>
      </div>
    );
  }

  return (
    <div
      className="fixed inset-0 z-[95]"
      data-testid="tour"
      data-step={step.id}
      data-chapter={group.id}
      data-found={rect ? 'yes' : 'no'}
    >
      {/* Bloqueo de clics: entero, o en 4 piezas alrededor del hueco si el paso es «Probalo». */}
      {hole && interactive ? (
        <>
          <div className="absolute inset-x-0 top-0" style={{ height: hole.y }} />
          <div className="absolute inset-x-0 bottom-0" style={{ top: hole.y + hole.h }} />
          <div className="absolute left-0" style={{ top: hole.y, height: hole.h, width: hole.x }} />
          <div
            className="absolute right-0"
            style={{ top: hole.y, height: hole.h, left: hole.x + hole.w }}
          />
        </>
      ) : (
        <div className="absolute inset-0" />
      )}
      {hole ? (
        <div
          className="pointer-events-none absolute rounded-xl border-2 border-accent transition-all duration-200"
          style={{
            left: hole.x,
            top: hole.y,
            width: hole.w,
            height: hole.h,
            boxShadow: '0 0 0 9999px rgba(5,8,14,0.74)',
          }}
          data-testid="tour-spot"
        />
      ) : (
        <div className="pointer-events-none absolute inset-0 bg-[rgba(5,8,14,0.74)]" />
      )}
      <div
        ref={cardRef}
        role="dialog"
        aria-modal="true"
        aria-label={step.title}
        className="absolute flex w-[min(360px,calc(100vw-24px))] flex-col gap-2 rounded-xl border border-accent/60 bg-raised p-3 text-sm shadow-2xl"
        style={{ left: pos.x, top: pos.y }}
        data-testid="tour-card"
      >
        <Progress run={run} />
        <div>
          <div className="text-xs font-semibold uppercase tracking-wide text-accent">
            {group.title} · {p.step + 1}/{p.steps}
          </div>
          <h2 className="text-base font-semibold" data-testid="tour-title">
            {step.title}
          </h2>
          <p className="text-ink/90" data-testid="tour-text">
            {step.text}
          </p>
          {step.id === 'ptt' && <ElevationNotice compact />}
          {step.try && (
            <p
              className={`mt-1 font-semibold ${tried ? 'text-ok' : 'text-accent'}`}
              data-testid="tour-try"
              data-done={tried}
            >
              {tried ? '¡Listo!' : step.try.hint}
            </p>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={prevStep}
            disabled={p.chapter === 0 && p.step === 0}
            className="rounded-lg border border-line px-2.5 py-1 disabled:opacity-40"
            data-testid="tour-prev"
          >
            ← Anterior
          </button>
          <button
            type="button"
            onClick={nextStep}
            className="rounded-lg bg-accent px-3 py-1 font-semibold text-bg"
            data-testid="tour-next"
            autoFocus
          >
            {last ? 'Terminar' : 'Siguiente →'}
          </button>
          {run.kind !== 'news' && p.chapters > 1 && (
            <button
              type="button"
              onClick={skipChapter}
              className="rounded-lg border border-line px-2.5 py-1 text-dim hover:text-ink"
              data-testid="tour-skip-chapter"
            >
              Saltar capítulo
            </button>
          )}
          <button
            type="button"
            onClick={skipAll}
            className="ml-auto px-1 py-1 text-xs text-dim underline hover:text-ink"
            data-testid="tour-skip-all"
          >
            {run.kind === 'chapter' || run.kind === 'news' ? 'Cerrar' : 'Saltar todo'}
          </button>
        </div>
      </div>
    </div>
  );
}

/** Barra de progreso por capítulo: un tramo por capítulo, el actual se llena paso a paso. */
function Progress({ run }: { run: NonNullable<ReturnType<typeof useTour>['run']> }) {
  return (
    <div
      className="flex gap-1"
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={run.groups.length}
      aria-valuenow={run.gi + 1}
      aria-label={`Capítulo ${run.gi + 1} de ${run.groups.length}`}
      data-testid="tour-progress"
    >
      {run.groups.map((g, i) => {
        const frac = i < run.gi ? 1 : i > run.gi ? 0 : (run.si + 1) / Math.max(1, g.steps.length);
        return (
          <div
            key={g.id}
            className="h-1.5 flex-1 overflow-hidden rounded-full bg-line"
            title={g.title}
          >
            <div className="h-full bg-accent" style={{ width: `${frac * 100}%` }} />
          </div>
        );
      })}
    </div>
  );
}

/** Primera vez: ofrece el tour corto (preset Simple) o el completo, o saltear todo. */
export function TourLauncher({ settings, onSkip }: { settings: Settings; onSkip: () => void }) {
  const simple = settings.hudPreset === 'simple';
  return (
    <div
      className="fixed inset-0 z-[95] grid place-items-center bg-bg/95 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Bienvenida a Nahizu Sensei"
      data-testid="tour-launcher"
    >
      <div className="flex w-full max-w-lg flex-col gap-4 rounded-2xl border border-line bg-panel p-6">
        <img src="/logo-horizontal.svg" alt="Nahizu Sensei" className="h-10 w-auto self-start" />
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Te muestro la app en un minuto</h1>
          <p className="mt-1 text-dim">
            Un recorrido sobre la app real, con una partida de ejemplo. Podés saltearlo cuando
            quieras y volver a verlo desde «?» Ayuda.
          </p>
        </div>
        <div className="flex flex-col gap-2 sm:flex-row">
          <button
            type="button"
            onClick={() => startTour('short')}
            className={`flex-1 rounded-lg px-4 py-2.5 font-semibold ${simple ? 'bg-accent text-bg' : 'border border-line'}`}
            data-testid="tour-start-short"
          >
            Tour corto · 1 min
          </button>
          <button
            type="button"
            onClick={() => startTour('full')}
            className={`flex-1 rounded-lg px-4 py-2.5 font-semibold ${simple ? 'border border-line' : 'bg-accent text-bg'}`}
            data-testid="tour-start-full"
          >
            Tour completo · 3 a 4 min
          </button>
        </div>
        <button
          type="button"
          onClick={onSkip}
          className="self-start text-sm text-dim underline hover:text-ink"
          data-testid="tour-launcher-skip"
        >
          Saltar todo
        </button>
      </div>
    </div>
  );
}

/** Al terminar el tour corto: ofrece «Ver todo». */
export function TourShortEnd() {
  const { endedShort } = useTour();
  if (!endedShort) return null;
  return (
    <div
      className="toast-in fixed bottom-4 left-1/2 z-[95] flex w-[min(420px,calc(100vw-24px))] -translate-x-1/2 flex-col gap-2 rounded-xl border border-accent/50 bg-raised p-3 text-sm shadow-2xl"
      data-testid="tour-short-end"
    >
      <p>Eso fue lo esencial. Hay más: runas, voz, modos, ajustes…</p>
      <div className="flex gap-2">
        <button
          type="button"
          onClick={() => startTour('full')}
          className="rounded-lg bg-accent px-3 py-1 font-semibold text-bg"
          data-testid="tour-see-all"
        >
          Ver todo
        </button>
        <button
          type="button"
          onClick={dismissShortEnd}
          className="rounded-lg border border-line px-3 py-1"
          data-testid="tour-short-done"
        >
          Listo
        </button>
      </div>
    </div>
  );
}

/** Marca el tour como visto en los ajustes (para que no vuelva a salir solo). */
export const markOnboarded = () => putSettings({ onboarded: true });
