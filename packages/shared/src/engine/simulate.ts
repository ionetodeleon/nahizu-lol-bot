import type { Item } from '../ddragon';
import type { LiveSnapshot } from '../game';
import { normalizeItemId } from '../items';
import { buildAdvice, type BuildAdvice, type EngineInput } from './advice';
import type { BuildStage } from './build-plan';

export interface SimulatedStep {
  stage: BuildStage;
  coreIndex: number | null;
  /** Ítems comprados en este paso (los iniciales son varios). */
  items: Item[];
  reason: string;
  /** De dónde salió el paso: `meta` o `plantilla` (iniciales y core), `defecto`/`situacional` (botas) o `composición` (situacionales). */
  /** Partidas de la meta detrás del paso (si salió de la meta). */
  n: number | null;
  preliminary: boolean;
  source: 'meta' | 'high_elo' | 'plantilla' | 'defecto' | 'situacional' | 'composición';
}

/**
 * Simula una partida "comprando" lo que recomienda el motor, paso a paso: iniciales → core → botas → core → situacionales.
 * Sirve para revisar que la build COMPLETA sea razonable (tests por arquetipo y `pnpm engine:demo`). No es una predicción de partida.
 */
export function simulateBuild(
  base: Omit<EngineInput, 'snapshot'> & { snapshot: LiveSnapshot },
  opts: { steps?: number; stepSeconds?: number; gold?: number } = {},
): { steps: SimulatedStep[]; advices: BuildAdvice[] } {
  const steps: SimulatedStep[] = [];
  const advices: BuildAdvice[] = [];
  const me = base.snapshot.players.find((p) => p.isActive);
  if (!me) return { steps, advices };
  let items = [...me.items];
  let time = base.snapshot.gameTime;
  const total = opts.steps ?? 9;
  for (let i = 0; i < total; i++) {
    const snapshot: LiveSnapshot = {
      ...base.snapshot,
      gameTime: time,
      activePlayer: {
        ...base.snapshot.activePlayer,
        currentGold: opts.gold ?? (i === 0 ? 500 : 4000),
      },
      players: base.snapshot.players.map((p) => (p.isActive ? { ...p, items } : p)),
    };
    const advice = buildAdvice({ ...base, snapshot });
    advices.push(advice);
    if (!advice.supported || !advice.build || !advice.next) break;
    const bought =
      advice.build.stage === 'starting' ? (advice.plan?.buyNow ?? []) : [advice.next.item];
    const b = advice.build;
    const source: SimulatedStep['source'] =
      b.stage === 'starting'
        ? b.startSource
        : b.stage === 'core'
          ? b.coreSource
          : b.stage === 'boots'
            ? advice.next.item.id === b.bootsDefaultId
              ? b.bootsSource === 'high_elo'
                ? 'high_elo'
                : b.bootsSource === 'meta'
                  ? 'meta'
                  : 'defecto'
              : 'situacional'
            : b.situationalSource === 'meta'
              ? 'meta'
              : 'composición';
    steps.push({
      stage: b.stage,
      coreIndex: b.coreIndex,
      items: bought,
      reason: advice.reason,
      n: b.sample?.games ?? null,
      preliminary: b.sample?.preliminary ?? false,
      source,
    });
    items = [
      ...items,
      ...bought.map((b, k) => ({ id: normalizeItemId(b.id), slot: items.length + k, count: 1 })),
    ];
    time += opts.stepSeconds ?? (i === 0 ? 200 : 300);
  }
  return { steps, advices };
}
