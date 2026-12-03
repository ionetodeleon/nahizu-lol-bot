'use client';

import { useSyncExternalStore } from 'react';
import {
  CHAPTERS,
  NEWS,
  sceneOf,
  stepsOf,
  type NewsEntry,
  type SceneId,
  type TourStep,
} from './chapters';

export type TourKind = 'full' | 'short' | 'chapter' | 'news';

interface Group {
  id: string;
  title: string;
  scene: SceneId;
  steps: TourStep[];
}

export interface TourRun {
  kind: TourKind;
  groups: Group[];
  /** Capítulo y paso actuales. */
  gi: number;
  si: number;
  /** Para «Ver todo»: el tour corto ofrece seguir con el completo al terminar. */
  essentialOnly: boolean;
  /** Pasos con «Probalo» ya hechos. */
  tried: string[];
}

interface TourState {
  run: TourRun | null;
  /** El tour terminó (o se salteó): se muestra la pantalla de cierre del tour corto, si corresponde. */
  endedShort: boolean;
}

let state: TourState = { run: null, endedShort: false };
const listeners = new Set<() => void>();
const set = (s: TourState) => {
  state = s;
  for (const l of listeners) l();
};

type EndHandler = (kind: TourKind, finished: boolean, news?: NewsEntry) => void;
let onEnd: EndHandler = () => {};
/** La app registra qué hacer al terminar (marcar «onboarded», «novedades vistas»…). */
export function setTourEndHandler(h: EndHandler): void {
  onEnd = h;
}

export function useTour(): TourState {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => state,
    () => state,
  );
}

const groupsFor = (essentialOnly: boolean): Group[] =>
  CHAPTERS.map((c) => ({
    id: c.id,
    title: c.title,
    scene: c.scene,
    steps: stepsOf(c, essentialOnly).map((s) => ({ ...s, scene: sceneOf(c, s) })),
  })).filter((g) => g.steps.length > 0);

/** Arranca el tour completo (`full`), el corto de lo esencial (`short`), un capítulo (`chapter`, opcionalmente desde un paso) o las novedades. */
export function startTour(
  kind: TourKind,
  opts: { chapterId?: string; stepId?: string; newsId?: string } = {},
): void {
  if (kind === 'news') {
    const n = NEWS.find((x) => x.id === opts.newsId) ?? NEWS[NEWS.length - 1];
    if (!n) return;
    set({
      endedShort: false,
      run: {
        kind,
        groups: [
          {
            id: `news-${n.id}`,
            title: n.title,
            scene: n.steps[0]?.scene ?? 'lobby',
            steps: n.steps,
          },
        ],
        gi: 0,
        si: 0,
        essentialOnly: false,
        tried: [],
      },
    });
    return;
  }
  const essentialOnly = kind === 'short';
  let groups = groupsFor(essentialOnly);
  const gi = 0;
  let si = 0;
  if (kind === 'chapter') {
    // Un capítulo suelto SIEMPRE completo (venís a buscar eso).
    const all = groupsFor(false);
    const idx = all.findIndex((g) => g.id === opts.chapterId);
    if (idx < 0) return;
    groups = [all[idx]!];
    si = Math.max(
      0,
      groups[0]!.steps.findIndex((s) => s.id === opts.stepId),
    );
  }
  set({
    endedShort: false,
    run: { kind, groups, gi, si, essentialOnly, tried: [] },
  });
}

export function currentStep(run: TourRun | null): { group: Group; step: TourStep } | null {
  if (!run) return null;
  const group = run.groups[run.gi];
  const step = group?.steps[run.si];
  return group && step ? { group, step } : null;
}

function end(finished: boolean): void {
  const run = state.run;
  if (!run) return;
  const wasShort = run.kind === 'short';
  const news =
    run.kind === 'news' ? NEWS.find((n) => run.groups[0]?.id === `news-${n.id}`) : undefined;
  set({ run: null, endedShort: wasShort && finished });
  onEnd(run.kind, finished, news);
}

export function nextStep(): void {
  const run = state.run;
  if (!run) return;
  const g = run.groups[run.gi]!;
  if (run.si < g.steps.length - 1) set({ ...state, run: { ...run, si: run.si + 1 } });
  else if (run.gi < run.groups.length - 1)
    set({ ...state, run: { ...run, gi: run.gi + 1, si: 0 } });
  else end(true);
}

export function prevStep(): void {
  const run = state.run;
  if (!run) return;
  if (run.si > 0) set({ ...state, run: { ...run, si: run.si - 1 } });
  else if (run.gi > 0) {
    const gi = run.gi - 1;
    set({ ...state, run: { ...run, gi, si: run.groups[gi]!.steps.length - 1 } });
  }
}

/** Salta lo que queda del capítulo y sigue con el próximo (en el último, termina). */
export function skipChapter(): void {
  const run = state.run;
  if (!run) return;
  if (run.gi < run.groups.length - 1) set({ ...state, run: { ...run, gi: run.gi + 1, si: 0 } });
  else end(true);
}

export function skipAll(): void {
  end(false);
}

export function dismissShortEnd(): void {
  set({ ...state, endedShort: false });
}

/** Marca un «Probalo» como hecho y avanza (una sola vez por paso). */
export function triedIt(action: string): void {
  const run = state.run;
  const cur = currentStep(run);
  if (!run || !cur || cur.step.try?.action !== action) return;
  if (run.tried.includes(cur.step.id)) return;
  set({ ...state, run: { ...run, tried: [...run.tried, cur.step.id] } });
  // Un instante para que se vea el resultado de lo que hizo; después avanza solo.
  setTimeout(() => {
    const now = currentStep(state.run);
    if (now?.step.id === cur.step.id) nextStep();
  }, 900);
}

/** Cuenta de pasos para la barra de progreso. */
export function progressOf(run: TourRun): {
  chapter: number;
  chapters: number;
  step: number;
  steps: number;
} {
  return {
    chapter: run.gi,
    chapters: run.groups.length,
    step: run.si,
    steps: run.groups[run.gi]!.steps.length,
  };
}
