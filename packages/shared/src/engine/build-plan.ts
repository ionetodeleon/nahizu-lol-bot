import type { Champion, Item } from '../ddragon';
import { normalizeItemId, type ItemIndex } from '../items';
import type { ThreatProfile } from '../recommendation';
import { ARCHETYPES, archetypeOf, type ArchetypeFile } from './archetypes';
import {
  eligibleFor,
  itemFlags,
  passiveConflict,
  type ChampionRole,
  type ScoredItem,
} from './candidates';
import { ANTI } from './kits';
import type { MetaProvider } from './meta';
import { progressOf } from './purchase';

/**
 * Estructura de una build: ítems iniciales → primer core → botas → segundo y tercer core → situacionales (4 a 6).
 * El core sale de la META del campeón/rol (orden de los 3 primeros legendarios) o, sin muestra suficiente, de la PLANTILLA de su arquetipo.
 * La composición enemiga solo toca los situacionales y las botas: un ítem defensivo no va de primero salvo una excepción explícita.
 */
export type BuildStage = 'starting' | 'core' | 'boots' | 'situational';

export interface BuildConfig {
  /** Excepción explícita: con una composición extrema se permite un ítem defensivo como PRIMER ítem (y entonces lo dice). */
  extremeFirstItem: { enabled: boolean; apShare: number; adShare: number; minBurstThreats: number };
  /** Fracción del precio ya cubierta con componentes para considerar que el jugador "empezó ese camino". */
  pathProgress: number;
  /** Hasta qué segundo de partida se muestran los ítems iniciales (si el inventario está vacío). */
  startingUntilSec: number;
  /** Máximo de opciones por paso (las únicas entre las que puede elegir el LLM). */
  maxOptions: number;
}

export const DEFAULT_BUILD_CONFIG: BuildConfig = {
  extremeFirstItem: { enabled: true, apShare: 0.85, adShare: 0.85, minBurstThreats: 2 },
  pathProgress: 0.25,
  startingUntilSec: 180,
  maxOptions: 3,
};

export interface BuildPlan {
  archetype: { id: string; label: string };
  coreSource: 'meta' | 'plantilla';
  stage: BuildStage;
  /** 1 a 3 cuando `stage === 'core'`. */
  coreIndex: number | null;
  /** Opciones del paso actual; la primera es la recomendada. El LLM solo puede elegir entre estas. */
  options: ScoredItem[];
  /** Ítems iniciales a comprar (solo en `stage === 'starting'`). */
  startingIds: number[];
  /** Avisos: "primero terminá X", "seguís el camino de Y", compras que no encajan. */
  notes: string[];
  /** Si hay una excepción defensiva como primer ítem, el texto que la explica. */
  exception: string | null;
  /** Lo que viene después del paso actual, en orden (core restantes, botas y situacionales). */
  rest: Item[];
  /** Datos de la meta detrás del core (si el core salió de la meta). */
  metaCore: { games: number; winrate: number } | null;
}

export interface PlanBuildInput {
  champion: Champion | undefined;
  role: ChampionRole;
  position: string;
  ownedList: readonly number[];
  index: ItemIndex;
  gold: number;
  gameTime: number;
  threat: ThreatProfile;
  /** Puntúa un ítem con el contexto de la partida (para los motivos y el desempate). */
  score: (item: Item) => ScoredItem;
  /** Legendarios válidos puntuados contra la composición, mejor primero: de acá salen los situacionales. */
  situational: readonly ScoredItem[];
  /** Botas válidas puntuadas contra la composición. */
  boots: readonly ScoredItem[];
  championKey: number | null;
  meta?: MetaProvider | undefined;
  archetypes?: ArchetypeFile;
  config?: BuildConfig;
}

const isLegendary = (index: ItemIndex, id: number) => index.get(id)?.kind === 'legendary';

/** Un ítem encaja con el campeón: de su clase y, si el arquetipo es de "carry", solo defensivos con función concreta (anti-X). */
export function coherentFor(
  item: Item,
  role: ChampionRole,
  situacionales: 'anti' | 'completo',
  meta?: { reliable: boolean; winrate: number; baseWinrate?: number } | undefined,
): boolean {
  const f = itemFlags(item);
  if (!eligibleFor(role, f)) return false;
  if (situacionales === 'completo') return true;
  const offense =
    (role === 'ad' && f.ad) || (role === 'ap' && f.ap) || (role === 'hybrid' && (f.ad || f.ap));
  if (offense) return true;
  const anti = [ANTI.burst, ANTI.cc, ANTI.crit, ANTI.heal, ANTI.shield].some((s) => s.has(item.id));
  if (anti) return true;
  // La meta puede respaldar un ítem poco común (con muestra confiable y mejor winrate que el base).
  return !!meta?.reliable && meta.winrate >= (meta.baseWinrate ?? 0.5);
}

export function planBuild(input: PlanBuildInput): BuildPlan {
  const { champion, role, index, ownedList, gold, gameTime, threat } = input;
  const file = input.archetypes ?? ARCHETYPES;
  const config = input.config ?? DEFAULT_BUILD_CONFIG;
  const archId = archetypeOf(champion, file);
  const tpl = file.archetypes[archId] ?? file.archetypes.bruiser!;
  const query = {
    championKey: input.championKey ?? 0,
    position: input.position,
    tags: threat.tags,
  };

  const ownedSet = new Set(ownedList);
  const completed = [...ownedSet].filter((id) => isLegendary(index, id)).length;
  const hasBoots = ownedList.some((id) => {
    const i = index.get(id);
    return i?.kind === 'boots' && i.id !== 1001;
  });
  const ownedFirstItems = ownedList.filter((id) => {
    const k = index.get(id)?.kind;
    return k !== 'trinket';
  });

  // ── Core: de la meta si tiene muestra suficiente; si no, de la plantilla del arquetipo.
  const metaCore = input.meta?.coreBuild?.(query);
  const useMeta = !!metaCore && metaCore.reliable && metaCore.ids.length > 0;
  const usable = (id: number): Item | undefined => {
    const it = index.get(normalizeItemId(id));
    if (!it || !it.purchasable) return undefined;
    if (it.requiredChampion && it.requiredChampion !== champion?.id) return undefined;
    return it;
  };
  const poolFor = (k: number): Item[] => {
    const ids =
      useMeta && metaCore?.ids[k] !== undefined ? [metaCore.ids[k]!] : (tpl.core[k] ?? []);
    return ids.map(usable).filter((i): i is Item => !!i);
  };
  const available = (items: Item[]) =>
    items.filter((i) => !ownedSet.has(i.id) && !passiveConflict(i, ownedSet, index));

  const mk = (items: Item[]): ScoredItem[] =>
    items.slice(0, config.maxOptions).map((i) => input.score(i));
  const sitPool = input.situational
    .filter((c) => !ownedSet.has(c.item.id))
    .filter((c) => {
      const st = input.meta?.itemStat?.(c.item.id, query);
      return coherentFor(c.item, role, tpl.situacionales, st);
    });
  const bootsRanked = [...input.boots]
    .map((b) => {
      const pref = tpl.botas.indexOf(b.item.id);
      return { b, rank: b.score + (pref === 0 ? 6 : pref > 0 ? 3 : 0) };
    })
    .sort((x, y) => y.rank - x.rank || y.b.item.goldTotal - x.b.item.goldTotal)
    .map((x) => x.b);

  // ── Etapa actual
  const notes: string[] = [];
  let exception: string | null = null;
  let stage: BuildStage;
  let coreIndex: number | null = null;
  let options: ScoredItem[] = [];
  let startingIds: number[] = [];

  const jungle = input.position === 'jungle';
  const startingList = (input.meta?.startItems?.(query) ?? tpl.iniciales)
    .map(usable)
    .filter((i): i is Item => !!i);
  const emptyInventory = ownedFirstItems.length === 0;

  if (!jungle && emptyInventory && gameTime < config.startingUntilSec && startingList.length > 0) {
    stage = 'starting';
    // Con el oro disponible, en orden (la poción cuesta 50: con 500 entran Doran + poción).
    let left = gold;
    const picked: Item[] = [];
    for (const it of startingList) {
      if (it.goldTotal <= left) {
        picked.push(it);
        left -= it.goldTotal;
      }
    }
    const list = picked.length > 0 ? picked : startingList.slice(0, 1);
    startingIds = list.map((i) => i.id);
    options = list.map((i) => input.score(i));
  } else if (
    completed === 0 ||
    (completed >= 1 && completed < 3 && !(completed === 1 && !hasBoots))
  ) {
    stage = 'core';
    coreIndex = completed + 1;
  } else if (completed === 1 && !hasBoots && bootsRanked.length > 0) {
    stage = 'boots';
    options = bootsRanked.slice(0, config.maxOptions);
  } else if (completed < 3) {
    stage = 'core';
    coreIndex = completed + 1;
  } else {
    stage = 'situational';
    options = sitPool.slice(0, Math.max(config.maxOptions, 6));
  }

  if (stage === 'core' && coreIndex !== null) {
    const k = Math.min(coreIndex - 1, 2);
    let pool = available(poolFor(k));
    // Si el slot ya no tiene opciones (el jugador compró varias del pool), se prueba con el siguiente.
    for (let kk = k + 1; pool.length === 0 && kk < 3; kk++) pool = available(poolFor(kk));
    if (pool.length === 0) pool = sitPool.slice(0, config.maxOptions).map((c) => c.item); // sin plantilla útil: el mejor situacional
    options = mk(pool);

    // Camino ya empezado: componentes comprados que llevan a un ítem coherente.
    const started = input.situational
      .concat(options)
      .map((c) => ({ c, p: progressOf(c.item, ownedList, index) }))
      .filter((x) => x.p >= config.pathProgress && !ownedSet.has(x.c.item.id))
      .sort((a, b) => b.p - a.p);
    const best = started.find((x) => coherentFor(x.c.item, role, tpl.situacionales));
    if (best && !options.some((o) => o.item.id === best.c.item.id)) {
      const parts = index
        .allComponents(best.c.item.id)
        .filter((c) => ownedSet.has(c.id))
        .map((c) => c.name);
      options = [best.c, ...options].slice(0, config.maxOptions);
      notes.push(
        `Seguís el camino de ${best.c.item.name}${parts.length ? ` (ya tenés ${[...new Set(parts)].join(' y ')})` : ''}.`,
      );
    } else if (best && options[0]?.item.id === best.c.item.id) {
      // el camino empezado coincide con el core: nada que avisar
    } else {
      const off = started.find((x) => !coherentFor(x.c.item, role, tpl.situacionales));
      if (off && options[0]) {
        const parts = index
          .allComponents(off.c.item.id)
          .filter((c) => ownedSet.has(c.id))
          .map((c) => c.name);
        notes.push(
          `Lo que compraste${parts.length ? ` (${[...new Set(parts)].join(' y ')})` : ''} lleva a ${off.c.item.name}, que no encaja con tu build: tu core sigue siendo ${options[0].item.name}.`,
        );
      }
    }
    // "Primero terminá X": hay componentes de un situacional pero todavía falta el core.
    if (!notes.length && options[0]) {
      const later = sitPool.find(
        (c) =>
          !options.some((o) => o.item.id === c.item.id) &&
          progressOf(c.item, ownedList, index) >= 0.2,
      );
      if (later)
        notes.push(
          `Ya tenés partes de ${later.item.name}, pero primero terminá ${options[0].item.name}.`,
        );
    }

    // Excepción explícita: composición extrema con asesinos con burst → un ítem defensivo con función concreta como PRIMER ítem.
    const ex = config.extremeFirstItem;
    if (ex.enabled && completed === 0 && coreIndex === 1 && role !== 'tank') {
      const share =
        threat.damage.ap >= ex.apShare
          ? ['mágico', threat.damage.ap]
          : threat.damage.ad >= ex.adShare
            ? ['físico', threat.damage.ad]
            : null;
      if (share && threat.burstThreats.length >= ex.minBurstThreats) {
        const def = sitPool.find((c) => ANTI.burst.has(c.item.id) || ANTI.cc.has(c.item.id));
        if (def) {
          exception = `Excepción: el ${Math.round(Number(share[1]) * 100)}% del daño rival es ${String(share[0])} y ${threat.burstThreats.slice(0, 3).join(', ')} te pueden matar de golpe; empezás por ${def.item.name} y después seguís con tu core.`;
          options = [def, ...options].slice(0, config.maxOptions);
        }
      }
    }
  }

  // ── Lo que viene después (para "Resto de la build")
  const rest: Item[] = [];
  const push = (i: Item | undefined) => {
    if (
      i &&
      !rest.some((r) => r.id === i.id) &&
      !options.some((o) => o.item.id === i.id) &&
      !ownedSet.has(i.id)
    )
      rest.push(i);
  };
  const doneSlots =
    stage === 'core' && coreIndex !== null ? coreIndex : stage === 'situational' ? 3 : completed;
  const nextCoreFrom = stage === 'starting' ? 0 : doneSlots;
  const bootsFirst = bootsRanked[0]?.item;
  if (stage === 'starting' || (stage === 'core' && coreIndex === 1)) {
    if (stage === 'starting') push(available(poolFor(0))[0]);
    if (!hasBoots) push(bootsFirst);
  }
  for (let k = Math.max(nextCoreFrom, stage === 'starting' ? 1 : 0); k < 3; k++)
    push(available(poolFor(k))[0]);
  if (stage === 'boots') {
    /* las botas ya son el paso actual */
  } else if (!hasBoots) push(bootsFirst);
  for (const c of sitPool) {
    if (rest.length >= 6) break;
    if (!rest.some((r) => r.passives.some((p) => c.item.passives.includes(p)))) push(c.item);
  }

  return {
    archetype: { id: archId, label: tpl.etiqueta },
    coreSource: useMeta ? 'meta' : 'plantilla',
    stage,
    coreIndex,
    options,
    startingIds,
    notes,
    exception,
    rest: rest.slice(0, 5),
    metaCore: useMeta && metaCore ? { games: metaCore.games, winrate: metaCore.winrate } : null,
  };
}
