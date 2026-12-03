import type {
  DdragonLocaleData,
  DiffEvent,
  ItemRecommendation,
  ServerEvent,
  ThreatProfile,
} from '@lolcoach/shared';
import type { Config } from '../config';
import type { MetaService } from '../meta/provider';
import { GamePipeline } from '../pipeline';
import { StateStore } from '../state';
import { championLookup, stateAt, toSnapshot } from './engine';
import type { Expectation, SimScenario } from './scenario';

export interface FrameResult {
  t: number;
  rec: ItemRecommendation | null;
  threat: ThreatProfile | null;
  events: DiffEvent[];
}

/** Reproduce la partida del escenario cuadro por cuadro por el pipeline real (sin reloj: instantáneo). */
export function runScenario(
  sc: SimScenario,
  o: { config: Config; data: DdragonLocaleData; meta?: MetaService },
): FrameResult[] {
  const state = new StateStore(o.config);
  let recs: ItemRecommendation | null = null;
  let threat: ThreatProfile | null = null;
  let events: DiffEvent[] = [];
  const orig = state.hub.broadcast.bind(state.hub);
  state.hub.broadcast = (e: ServerEvent, sticky?: boolean) => {
    if (e.type === 'item_recommendation') recs = e.recommendation ?? null;
    else if (e.type === 'threat_profile') threat = e.profile ?? null;
    else if (e.type === 'diff') events.push(...e.events);
    return orig(e, sticky);
  };
  const pipeline = new GamePipeline(state, { get: () => o.data }, 'es_MX', o.meta);
  const find = championLookup(o.data.champions);
  const out: FrameResult[] = [];
  for (const f of sc.game?.frames ?? []) {
    events = [];
    pipeline.push(toSnapshot(sc, stateAt(sc, f.t), find));
    out.push({ t: f.t, rec: recs, threat, events: [...events] });
  }
  return out;
}

const at = (frames: FrameResult[], t: number): FrameResult | undefined =>
  [...frames].reverse().find((f) => f.t <= t) ?? frames[0];

/** Devuelve los motivos por los que el escenario no cumple lo esperado (vacío = OK). */
export function evaluate(
  sc: SimScenario,
  frames: FrameResult[],
  data: DdragonLocaleData,
): string[] {
  const name = (id: number) => data.items.find((i) => i.id === id)?.name ?? String(id);
  const fails: string[] = [];
  for (const ex of sc.expect) {
    const f = at(frames, ex.at);
    const tag = `[${sc.name} @${ex.at}s${ex.note ? ` — ${ex.note}` : ''}]`;
    if (!f?.rec) {
      if (
        ex.next ||
        ex.notNext ||
        ex.stage ||
        ex.bootsHint !== undefined ||
        ex.complete !== undefined ||
        ex.swap !== undefined
      )
        fails.push(`${tag} no hay recomendación`);
    } else {
      const rec = f.rec;
      if (ex.next && !ex.next.includes(rec.nextItemId))
        fails.push(
          `${tag} próximo ítem ${name(rec.nextItemId)} (${rec.nextItemId}); esperaba ${ex.next.map(name).join(' / ')}`,
        );
      if (ex.notNext?.includes(rec.nextItemId))
        fails.push(`${tag} recomienda ${name(rec.nextItemId)}, que no debería`);
      if (ex.stage && rec.stage !== ex.stage)
        fails.push(`${tag} etapa ${rec.stage}; esperaba ${ex.stage}`);
      if (ex.bootsHint !== undefined && !!rec.boots !== ex.bootsHint)
        fails.push(
          ex.bootsHint
            ? `${tag} tendría que avisar que faltan botas`
            : `${tag} avisa que faltan botas pero ya las tenés (${name(rec.boots?.itemId ?? 0)})`,
        );
    }
    if (f?.rec) {
      const rec = f.rec;
      if (ex.complete !== undefined && !!rec.complete !== ex.complete)
        fails.push(
          `${tag} build ${rec.complete ? 'completa' : 'incompleta'}; esperaba ${ex.complete ? 'completa' : 'incompleta'}`,
        );
      if (ex.swap !== undefined && !!rec.swap !== ex.swap)
        fails.push(
          ex.swap
            ? `${tag} tendría que sugerir un intercambio`
            : `${tag} sugiere vender ${name(rec.swap?.sellId ?? 0)} por ${name(rec.swap?.buyId ?? 0)}, que no mejora lo suficiente`,
        );
      if (ex.swapSell && !(rec.swap && ex.swapSell.includes(rec.swap.sellId)))
        fails.push(
          `${tag} vende ${rec.swap ? name(rec.swap.sellId) : 'nada'}; esperaba ${ex.swapSell.map(name).join(' / ')}`,
        );
      if (ex.swapBuy && !(rec.swap && ex.swapBuy.includes(rec.swap.buyId)))
        fails.push(
          `${tag} compra ${rec.swap ? name(rec.swap.buyId) : 'nada'}; esperaba ${ex.swapBuy.map(name).join(' / ')}`,
        );
      for (const id of ex.neverSell ?? [])
        if (rec.sellId === id || rec.swap?.sellId === id || rec.boots?.sellId === id)
          fails.push(`${tag} pide vender ${name(id)}, que no ocupa lugar`);
    }
    if (ex.eventCount) {
      const counts: Record<string, number> = {};
      for (const g of frames)
        if (g.t <= ex.at) for (const e of g.events) counts[e.type] = (counts[e.type] ?? 0) + 1;
      for (const [type, n] of Object.entries(ex.eventCount))
        if ((counts[type] ?? 0) !== n)
          fails.push(`${tag} eventos ${type}: ${counts[type] ?? 0}; esperaba ${n}`);
    }
    if (ex.minSlotOptions !== undefined && (f?.rec?.slotOptions?.length ?? 0) < ex.minSlotOptions)
      fails.push(
        `${tag} opciones de ranura: ${f?.rec?.slotOptions?.length ?? 0}; esperaba al menos ${ex.minSlotOptions}`,
      );
    if (ex.profile && f?.rec?.meta?.profile !== ex.profile)
      fails.push(`${tag} perfil ${f?.rec?.meta?.profile ?? 'sin meta'}; esperaba ${ex.profile}`);
    if (ex.mainThreat !== undefined) {
      const main = f?.threat?.mainThreat ?? '';
      if (main !== ex.mainThreat)
        fails.push(`${tag} amenaza principal "${main}"; esperaba "${ex.mainThreat}"`);
    }
    for (const n of ex.notThreat ?? [])
      if (f?.threat?.mainThreat === n) fails.push(`${tag} ${n} figura como amenaza y no debería`);
  }
  const ff = flipFlops(frames);
  if (ff > sc.maxFlipFlops)
    fails.push(
      `[${sc.name}] la recomendación vuelve atrás ${ff} veces (máximo ${sc.maxFlipFlops})`,
    );
  fails.push(...checkRules(sc, frames, data));
  return fails;
}

/** Reglas generales que valen para TODOS los escenarios (los bugs que no deben volver). */
function checkRules(sc: SimScenario, frames: FrameResult[], data: DdragonLocaleData): string[] {
  const fails: string[] = [];
  const known = new Set(data.items.map((i) => i.id));
  const byId = new Map(data.items.map((i) => [i.id, i]));
  for (const f of frames) {
    const rec = f.rec;
    if (rec) {
      for (const id of [rec.nextItemId, ...rec.pathIds])
        if (!known.has(id)) fails.push(`[${sc.name} @${f.t}s] ítem ${id} no está en Data Dragon`);
      if (/\b\d{4,5}\b/.test(`${rec.reason} ${rec.note ?? ''}`))
        fails.push(`[${sc.name} @${f.t}s] id pelado en el texto: "${rec.reason}"`);
    }
    for (const e of f.events) {
      const label = JSON.stringify(e);
      // Sin ventas falsas: un ítem que desaparece porque se completó otro (receta) o se consumió NO es una venta.
      if (e.type === 'enemy_item_sold') {
        const item = byId.get(e.itemId);
        if (item && (item.kind === 'consumable' || item.kind === 'trinket'))
          fails.push(`[${sc.name} @${f.t}s] venta falsa de ${item.name}: ${label}`);
      }
      if (/\b\d{4,5}\b/.test(String((e as { text?: string }).text ?? '')))
        fails.push(`[${sc.name} @${f.t}s] id pelado en un evento: ${label}`);
    }
  }
  return fails;
}

/** Cantidad de veces que el próximo ítem VOLVIÓ a uno que ya habías dejado (A→B→A) sin cambiar el inventario: el "salto" que se reportó. */
export function flipFlops(frames: FrameResult[]): number {
  let n = 0;
  const seen: number[] = [];
  for (const f of frames) {
    const id = f.rec?.nextItemId;
    if (!id) continue;
    const last = seen.at(-1);
    if (last !== id) {
      if (seen.slice(0, -1).includes(id) && last !== undefined) n++;
      seen.push(id);
    }
  }
  return n;
}

export type { Expectation };
