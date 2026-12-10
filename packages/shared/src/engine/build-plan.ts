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
import { thresholdsFor } from './threat';
import { wilsonLower, type MetaProvider } from './meta';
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
  /** Cuánto MÁS avanzado tiene que estar el camino empezado que el core de la meta para reemplazarlo (compartir un componente, como la Espada larga, no alcanza). */
  pathLead: number;
  /** Puntos de ventaja que necesita otra opción para desplazar a la que ya se estaba recomendando (histéresis): sin esto la recomendación salta con cada compra. */
  switchMargin: number;
  /** Un ítem con aportes contra la amenaza que sumen al menos esto (amenaza fuerte y REAL: asesinos adelantados, mucha curación…) salta el orden de la meta en las ranuras 4–6. */
  strongThreat: number;
  /** Dos opciones de una ranura con Wilson a menos de esto se consideran empatadas: ahí desempata la composición/estado del rival. */
  slotTie: number;
  /** Hasta qué segundo de partida se muestran los ítems iniciales (si el inventario está vacío). */
  startingUntilSec: number;
  /** Máximo de opciones por paso (las únicas entre las que puede elegir el LLM). */
  maxOptions: number;
}

export const DEFAULT_BUILD_CONFIG: BuildConfig = {
  extremeFirstItem: { enabled: true, apShare: 0.85, adShare: 0.85, minBurstThreats: 2 },
  pathProgress: 0.25,
  pathLead: 0.15,
  switchMargin: 10,
  strongThreat: 14,
  slotTie: 0.02,
  startingUntilSec: 180,
  maxOptions: 3,
};

export interface BuildPlan {
  archetype: { id: string; label: string };
  coreSource: 'meta' | 'plantilla';
  stage: BuildStage;
  /** 1 a 3 cuando `stage === 'core'`. */
  coreIndex: number | null;
  /** Legendarios completos que ya tiene el jugador (define la ranura que se está llenando). */
  completed: number;
  /** Opciones del paso actual; la primera es la recomendada. El LLM solo puede elegir entre estas. */
  options: ScoredItem[];
  /** Ítems iniciales a comprar (solo en `stage === 'starting'`). */
  startingIds: number[];
  /** De dónde salen los iniciales. */
  startSource: 'meta' | 'plantilla';
  /** Avisos: "primero terminá X", "seguís el camino de Y", compras que no encajan. */
  notes: string[];
  /** Si hay una excepción defensiva como primer ítem, el texto que la explica. */
  exception: string | null;
  /** Lo que viene después del paso actual, en orden (core restantes, botas y situacionales). */
  rest: Item[];
  /** Datos de la meta detrás del core (si el core salió de la meta). */
  metaCore: { games: number; winrate: number } | null;
  /** Ítems del core (de la meta o de la plantilla): con la build completa no se sugiere venderlos. */
  coreIds: number[];
  /** Cada paso del core de la meta con su muestra (`preliminary`: por debajo de la muestra mínima). `null` si el core sale de la plantilla. */
  coreSteps: Array<{
    itemId: number;
    games: number;
    winrate: number;
    /** Proporción de compras en ese paso (`null` si no se conoce). */
    share: number | null;
    preliminary: boolean;
  }> | null;
  /** Muestra de la meta detrás de la opción recomendada del paso actual (si la hay). */
  sample: { games: number; winrate: number | null; minSample: number; preliminary: boolean } | null;
  /** Botas por defecto: de la meta (la más jugada y ganadora) o del arquetipo. */
  bootsDefaultId: number | null;
  /** `meta` = de este campeón (con muestra o chica); `high_elo` = prestadas del perfil High elo; `plantilla` = por clase. */
  bootsSource: 'meta' | 'high_elo' | 'plantilla';
  /** De dónde salen los situacionales: lo que la meta construye en ese campeón/rol o el pool del arquetipo. */
  situationalSource: 'meta' | 'plantilla';
  /** Situacionales ya filtrados por pool y condiciones, ordenados por la composición (para los candidatos). */
  situational: ScoredItem[];
  /** Ranura (4–6) y, por cada opción, su n / winrate / participación según la meta; `null` si los situacionales no salen de datos por ranura. */
  slot: number | null;
  slotStats: Array<{
    itemId: number;
    games: number;
    winrate: number;
    share: number;
    reliable: boolean;
  }> | null;
}

/** Lo que se estaba recomendando en el paso anterior (para no saltar de un lado a otro). */
export interface PreviousTarget {
  itemId: number;
  stage: BuildStage;
  coreIndex: number | null;
  /** Legendarios que ya tenía cuando se recomendó (la ranura: si cambió, el objetivo anterior ya no vale para la histéresis). */
  completed?: number | undefined;
  /** Con la build completa: el ítem que se sugería comprar en un intercambio (histéresis: se mantiene con una mejora menor). */
  swapBuyId?: number | undefined;
}

export interface PlanBuildInput {
  /** Objetivo anterior: se mantiene salvo que cambie la etapa o la nueva opción gane por `switchMargin`. */
  previous?: PreviousTarget | undefined;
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

/** ¿Se cumple la condición de un ítem condicional (Dominik: armadura, Recordatorio Mortal: curación…)? */
export function conditionMet(
  cond: 'armadura' | 'curacion' | 'escudos' | 'resistencia_magica',
  t: ThreatProfile,
): boolean {
  switch (cond) {
    case 'armadura':
      return t.tanks.length >= 2 || t.armor >= thresholdsFor(t.mode).penetration;
    case 'curacion':
      return t.healing >= 1.5;
    case 'escudos':
      return t.shields >= 3;
    case 'resistencia_magica':
      return t.tanks.length >= 2 || t.magicResist >= thresholdsFor(t.mode).penetration;
  }
}

/** Umbrales para cambiar las botas por defecto por unas situacionales. */
export const BOOTS_SWAP = { adShare: 0.6, autoAttackers: 3, apShare: 0.6 } as const;

/**
 * Botas por defecto: la MÁS COMPRADA de la meta (con muestra) o, si no hay, la primera de la plantilla del arquetipo. No depende del rival:
 * las situacionales van solo en `bootsFor` (la parte adaptada).
 */
export function defaultBoots(
  champion: Champion | undefined,
  index: ItemIndex,
  meta: MetaProvider | undefined,
  query: { championKey: number; position: string; tags: ThreatProfile['tags'] },
  file: ArchetypeFile = ARCHETYPES,
): {
  id: number;
  source: 'meta' | 'high_elo' | 'plantilla';
  games: number;
  winrate: number | null;
  /** Muestra chica: se muestra el aviso («dato preliminar»). */
  small: boolean;
} {
  const archId = archetypeOf(champion, file);
  const tpl = file.archetypes[archId] ?? file.archetypes.bruiser!;
  const m = meta?.bootsDefault?.(query);
  const it = m ? index.get(m.id) : undefined;
  // Orden: partidas propias con botas → perfil High elo → plantilla por clase.
  if (m && it && it.purchasable && it.kind === 'boots')
    return {
      id: m.id,
      source: m.source === 'high_elo' ? 'high_elo' : 'meta',
      games: m.games,
      winrate: m.winrate,
      small: !m.reliable || m.source === 'high_elo',
    };
  return {
    id: tpl.botas[0]!,
    source: 'plantilla',
    games: 0,
    winrate: null,
    small: false,
  };
}

/**
 * Botas en orden de recomendación: la de por defecto (la de la meta si tiene muestra; si no, la del arquetipo) y, solo si la composición
 * lo justifica, antes de ella las situacionales de la plantilla: Mercurio con mucho control duro, Punteras de acero con un equipo AD de autoataques.
 */
export function bootsFor(
  input: {
    champion: Champion | undefined;
    index: ItemIndex;
    threat: ThreatProfile;
    boots: readonly ScoredItem[];
    score: (item: Item) => ScoredItem;
    meta?: MetaProvider | undefined;
    query?: { championKey: number; position: string; tags: ThreatProfile['tags'] };
  },
  file: ArchetypeFile = ARCHETYPES,
): ScoredItem[] {
  const tpl = file.archetypes[archetypeOf(input.champion, file)] ?? file.archetypes.bruiser!;
  const t = input.threat;
  const byId = new Map(input.boots.map((b) => [b.item.id, b]));
  const get = (id: number): ScoredItem | undefined => {
    const hit = byId.get(id);
    if (hit) return hit;
    const it = input.index.get(id);
    return it && it.purchasable && it.kind === 'boots' ? input.score(it) : undefined;
  };
  const fires = (id: number): boolean => {
    const c = file.botasSituacionales[String(id)];
    if (c === 'cc_alto') return t.hardCc >= thresholdsFor(t.mode).heavyCc;
    if (c === 'autoataques_ad')
      return (
        t.damage.ad >= BOOTS_SWAP.adShare && t.autoAttackers.length >= BOOTS_SWAP.autoAttackers
      );
    return false;
  };
  const query = input.query ?? { championKey: 0, position: '', tags: t.tags };
  let def = defaultBoots(input.champion, input.index, input.meta, query, file).id;
  if (!get(def)) def = tpl.botas[0]!; // la de la meta puede no estar disponible para este campeón
  const swaps = tpl.botas
    .filter((id) => id !== def && file.botasSituacionales[String(id)] && fires(id))
    // Control duro primero (Mercurio), después Punteras.
    .sort(
      (a, b) =>
        Number(file.botasSituacionales[String(b)] === 'cc_alto') -
        Number(file.botasSituacionales[String(a)] === 'cc_alto'),
    );
  // Tanque contra un equipo de mucha magia: Botas de Mercurio (parte adaptada, nunca la base).
  if (
    archetypeOf(input.champion, file) === 'tank' &&
    t.damage.ap >= BOOTS_SWAP.apShare &&
    def !== 3111 &&
    tpl.botas.includes(3111) &&
    !swaps.includes(3111)
  )
    swaps.unshift(3111);
  const out = [...swaps, def].map(get).filter((x): x is ScoredItem => !!x);
  // La de por defecto o las situacionales pueden no estar para este campeón: se cae al mejor puntuado.
  return out.length > 0 ? out : [...input.boots];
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
  // Cualquier botas de nivel 2 o 3 (compradas o mejoradas por la misión de rol) cuentan como "botas hechas".
  const hasBoots = ownedList.some((id) => index.isUpgradedBoots(id));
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
  // Ítems condicionales (Dominik, Recordatorio Mortal…): solo cuentan como situacionales y si la composición lo pide.
  const conditionOk = (id: number): boolean => {
    const c = file.condicionales[String(id)];
    return !c || conditionMet(c, threat);
  };
  const situationalAll = input.situational.filter((c) => conditionOk(c.item.id));
  const coherentOnly = (list: readonly ScoredItem[]) =>
    list
      .filter((c) => !ownedSet.has(c.item.id))
      .filter((c) => {
        const st = input.meta?.itemStat?.(c.item.id, query);
        return coherentFor(c.item, role, tpl.situacionales, st);
      });
  // Situacionales (ítems 4 a 6): primero lo que la META construye en este campeón/rol (fuera del core); la composición solo ordena entre esos.
  // Sin meta: únicamente ítems del pool del arquetipo (core + situacionalesExtra), nunca el catálogo entero.
  const coreIds = new Set<number>(useMeta && metaCore ? metaCore.ids : []);
  const metaPoolIds = new Set(
    (input.meta?.situationalPool?.(query) ?? [])
      .map((x) => x.id)
      .filter((id) => isLegendary(index, id) && !coreIds.has(id)),
  );
  const archetypePool = new Set<number>([...tpl.core.flat(), ...tpl.situacionalesExtra]);
  const inPool = (set: ReadonlySet<number>) => situationalAll.filter((c) => set.has(c.item.id));
  let situationalSource: 'meta' | 'plantilla' = 'plantilla';
  let sitList = coherentOnly(inPool(archetypePool));
  if (metaPoolIds.size > 0) {
    const fromMeta = coherentOnly(inPool(metaPoolIds));
    if (fromMeta.length >= 2) {
      situationalSource = 'meta';
      // Si la meta deja pocos, se completa con el pool del arquetipo (detrás de los de la meta).
      sitList =
        fromMeta.length >= 4
          ? fromMeta
          : [
              ...fromMeta,
              ...coherentOnly(inPool(archetypePool)).filter((c) => !fromMeta.includes(c)),
            ];
    }
  }
  // Un campeón sin pool útil (arquetipo desconocido, catálogo raro): se cae a todo lo coherente en vez de no recomendar nada.
  const sitPool = sitList.length >= 2 ? sitList : coherentOnly(situationalAll);
  const bootsRanked = bootsFor(
    { champion, index, threat, boots: input.boots, score: input.score, meta: input.meta, query },
    file,
  );
  const bootsDef = defaultBoots(champion, index, input.meta, query, file);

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
    const started = situationalAll
      .concat(options)
      .map((c) => ({ c, p: progressOf(c.item, ownedList, index) }))
      .filter((x) => x.p >= config.pathProgress && !ownedSet.has(x.c.item.id))
      .sort((a, b) => b.p - a.p);
    const best = started.find((x) => coherentFor(x.c.item, role, tpl.situacionales));
    // Si el camino empezado solo comparte componentes con el core (misma Espada larga), se SIGUE el core: solo lo reemplaza si va claramente más adelantado.
    const coreProgress = options[0] ? progressOf(options[0].item, ownedList, index) : 0;
    if (
      best &&
      !options.some((o) => o.item.id === best.c.item.id) &&
      best.p >= coreProgress + config.pathLead
    ) {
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

  // ── Ranuras 4–6 como MetaSRC: las opciones salen de lo que la meta completa EN ESA RANURA (con su n y winrate); la composición y el estado del rival
  // solo desempatan entre opciones parejas, salvo una amenaza fuerte y real, que puede adelantar un ítem concreto.
  let slot: number | null = null;
  let slotStats: BuildPlan['slotStats'] = null;
  if (stage === 'situational') {
    const wanted = Math.min(6, Math.max(4, completed + 1));
    const raw = input.meta?.slotOptions?.(wanted, query);
    const usableOptions = (raw ?? [])
      .map((o) => ({ o, item: usable(o.id) }))
      .filter(
        (x): x is { o: NonNullable<typeof raw>[number]; item: Item } =>
          !!x.item &&
          x.item.kind === 'legendary' &&
          !ownedSet.has(x.item.id) &&
          !passiveConflict(x.item, ownedSet, index) &&
          conditionOk(x.item.id) &&
          coherentFor(x.item, role, tpl.situacionales, undefined),
      );
    if (usableOptions.length >= 2) {
      // "Amenaza real": lo que sale del ESTADO de los enemigos (asesinos adelantados, curación, control, críticos), no del simple reparto de daño AD/AP.
      const REAL = new Set(['vs_burst', 'vs_healing', 'vs_cc', 'vs_crit']);
      const bonus = (si: ScoredItem) =>
        si.reasons.filter((r) => REAL.has(r.code)).reduce((a, r) => a + r.value, 0);
      const scored = usableOptions.map((x) => ({
        ...x,
        s: input.score(x.item),
        w: wilsonLower(x.o.winrate * x.o.games, x.o.games),
      }));
      const strong = scored
        .filter((x) => bonus(x.s) >= config.strongThreat)
        .sort((a, b) => bonus(b.s) - bonus(a.s));
      const rest = scored
        .filter((x) => !strong.includes(x))
        // Por rendimiento en la meta (Wilson); entre empatadas, la que mejor le va a la composición actual.
        .sort((a, b) => {
          const d = b.w - a.w;
          return Math.abs(d) >= config.slotTie ? d : b.s.score - a.s.score || d;
        });
      // Amenaza fuerte fuera de las opciones de la ranura (p. ej. Cimitarra Mercurial contra mucho control): se agrega al frente.
      const listed = new Set(scored.map((x) => x.item.id));
      const extra = sitPool
        .filter((c) => !listed.has(c.item.id) && bonus(c) >= config.strongThreat)
        .slice(0, 2);
      // Entre las amenazas fuertes: más peso primero y, a igual peso, las que la meta también muestra en esta ranura.
      const urgent = [
        ...strong.map((x) => ({ si: x.s, listed: true })),
        ...extra.map((si) => ({ si, listed: false })),
      ].sort((a, b) => bonus(b.si) - bonus(a.si) || Number(b.listed) - Number(a.listed));
      options = [...urgent.map((u) => u.si), ...rest.map((x) => x.s)].slice(
        0,
        Math.max(config.maxOptions, 6),
      );
      slot = wanted;
      situationalSource = 'meta';
      slotStats = scored.map((x) => ({
        itemId: x.item.id,
        games: x.o.games,
        winrate: x.o.winrate,
        share: x.o.share,
        reliable: x.o.reliable,
      }));
      if (extra.length > 0)
        notes.push(
          `Amenaza fuerte: ${extra.map((e) => e.item.name).join(' y ')} no es lo más usado en la ranura ${wanted}, pero pesa más por cómo viene el rival.`,
        );
    }
  }

  // Camino empezado en las ranuras 4–6: si el jugador ya compró componentes de OTRO legendario coherente (más avanzado que lo recomendado), ese pasa a ser
  // el ítem de esta ranura (no se queda esperando el anterior). El aviso del desvío lo da `describeDeviation`.
  let takenPath = false;
  if (stage === 'situational' && options.length > 0) {
    // Se compara con lo que se iba a recomendar en su lugar (la primera opción que no sea el propio candidato).
    const otherProgress = (id: number) => {
      const rival = options.find((o) => o.item.id !== id);
      return rival ? progressOf(rival.item, ownedList, index) : 0;
    };
    const best = situationalAll
      .filter((c) => c.item.kind === 'legendary' && !ownedSet.has(c.item.id))
      .filter((c) => !passiveConflict(c.item, ownedSet, index))
      .filter((c) => coherentFor(c.item, role, tpl.situacionales))
      .map((c) => ({ c, p: progressOf(c.item, ownedList, index) }))
      .filter(
        (x) => x.p >= config.pathProgress && x.p >= otherProgress(x.c.item.id) + config.pathLead,
      )
      .sort((a, b) => b.p - a.p)[0];
    if (best) {
      const parts = index
        .allComponents(best.c.item.id)
        .filter((c) => ownedSet.has(c.id))
        .map((c) => c.name);
      options = [best.c, ...options.filter((o) => o.item.id !== best.c.item.id)].slice(
        0,
        Math.max(config.maxOptions, 6),
      );
      notes.push(
        `Seguís el camino de ${best.c.item.name}${parts.length ? ` (ya tenés ${[...new Set(parts)].join(' y ')})` : ''}.`,
      );
      takenPath = true;
    }
  }

  // Histéresis: el objetivo anterior se mantiene mientras siga siendo una opción válida del MISMO paso y la nueva primera no gane por un margen claro.
  const prev = input.previous;
  // Solo dentro de la MISMA ranura: si el jugador completó otro ítem, el objetivo anterior ya no se sostiene (nunca queda clavado en un ítem que dejó de tener sentido).
  const sameSlot = prev?.completed === undefined || prev.completed === completed;
  if (
    prev &&
    !takenPath &&
    sameSlot &&
    prev.stage === stage &&
    prev.coreIndex === coreIndex &&
    options.length > 1
  ) {
    const keep = options.findIndex((o) => o.item.id === prev.itemId);
    if (keep > 0 && options[0]!.score - options[keep]!.score < config.switchMargin) {
      const [kept] = options.splice(keep, 1);
      options.unshift(kept!);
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

  // Muestra de la meta detrás de la opción recomendada: paso del core (n de ESE paso), botas por defecto o situacional.
  const minSample = input.meta?.minSample ?? 30;
  function sampleFor(): BuildPlan['sample'] {
    const top = options[0]?.item.id;
    if (top === undefined) return null;
    const mk = (games: number, winrate: number | null): NonNullable<BuildPlan['sample']> => ({
      games,
      winrate,
      minSample,
      preliminary: games < minSample,
    });
    if (stage === 'core' && useMeta && coreIndex !== null) {
      const step = metaCore?.steps?.[Math.min(coreIndex - 1, 2)];
      if (step && step.id === top) return mk(step.games, step.winrate);
      return null;
    }
    if (stage === 'boots' && bootsDef.source !== 'plantilla' && top === bootsDef.id) {
      const s = mk(bootsDef.games, bootsDef.winrate);
      return bootsDef.small ? { ...s, preliminary: true } : s;
    }
    if (stage === 'situational') {
      const ss = slotStats?.find((x) => x.itemId === top);
      if (ss) return mk(ss.games, ss.winrate);
      const st = input.meta?.itemStat?.(top, query);
      return st ? mk(st.games, st.winrate) : null;
    }
    return null;
  }

  return {
    archetype: { id: archId, label: tpl.etiqueta },
    coreSource: useMeta ? 'meta' : 'plantilla',
    completed,
    stage,
    coreIndex,
    options,
    startingIds,
    startSource: input.meta?.startItems?.(query) ? 'meta' : 'plantilla',
    notes,
    exception,
    rest: rest.slice(0, 5),
    metaCore: useMeta && metaCore ? { games: metaCore.games, winrate: metaCore.winrate } : null,
    coreIds: useMeta && metaCore ? [...metaCore.ids] : tpl.core.flat(),
    coreSteps:
      useMeta && metaCore?.steps
        ? metaCore.steps.map((x) => ({
            itemId: x.id,
            games: x.games,
            winrate: x.winrate,
            share: x.share ?? null,
            preliminary: x.games < minSample,
          }))
        : null,
    sample: sampleFor(),
    bootsDefaultId: bootsDef.id,
    bootsSource: bootsDef.source,
    situationalSource,
    situational: sitPool,
    slot,
    slotStats,
  };
}
