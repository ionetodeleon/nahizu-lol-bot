import { z } from 'zod';
import { MetaProfile } from './meta-profile';
import { PersonalBadge } from './personal';
import { SkillHint } from './skills';

/** Perfil de amenaza del equipo enemigo (lo calcula el motor determinístico, fase 4). */
export const ThreatTag = z.enum([
  'ad_heavy',
  'ap_heavy',
  'mixed_damage',
  'heavy_healing',
  'heavy_shields',
  'heavy_cc',
  'tanky',
  'burst_assassins',
  'crit_heavy',
]);
export type ThreatTag = z.infer<typeof ThreatTag>;

export const EnemyLabel = z.enum([
  'main_threat',
  'lane',
  'tank',
  'assassin',
  'crit',
  'healer',
  'cc',
  'shielder',
  /** Atrasado respecto del promedio de la partida: pesa poco (ventaja para vos). */
  'behind',
]);
export type EnemyLabel = z.infer<typeof EnemyLabel>;

/** Lectura por enemigo (para la fila del equipo rival en la UI). */
export const EnemyThreat = z.object({
  name: z.string(),
  championName: z.string(),
  championId: z.number().int().nullable(),
  /** Tipo de daño dominante estimado. */
  damageType: z.enum(['ad', 'ap', 'mixed']),
  labels: z.array(EnemyLabel),
  kills: z.number().int(),
  deaths: z.number().int(),
  assists: z.number().int(),
  /** Fuerza relativa al promedio de la partida (1 = parejo): escala el peso de este enemigo. */
  strength: z.number().default(1),
  completedItems: z.number().int().default(0),
  /** "va 6/3/4 con 2 ítems": el motivo visible. */
  summary: z.string().default(''),
});
export type EnemyThreat = z.infer<typeof EnemyThreat>;

export const ThreatProfile = z.object({
  /** Modo de la partida (`gameMode` de la Live API): ajusta los umbrales (ARAM = 5v5 en una sola calle). */
  mode: z.string().default('CLASSIC'),
  damage: z.object({ ad: z.number(), ap: z.number(), true: z.number() }),
  healing: z.number(),
  shields: z.number(),
  hardCc: z.number(),
  armor: z.number(),
  magicResist: z.number(),
  /** Asesinos que realmente pesan (no están atrasados). */
  burstThreats: z.array(z.string()),
  burstWeight: z.number().default(0),
  burstDetails: z
    .array(
      z.object({
        championName: z.string(),
        kills: z.number().int(),
        deaths: z.number().int(),
        assists: z.number().int(),
        completedItems: z.number().int(),
        strength: z.number(),
      }),
    )
    .default([]),
  critUsers: z.array(z.string()),
  /** Enemigos que pegan sobre todo con autoataques (tiradores, críticos, velocidad de ataque): lo que frenan las Punteras de acero. */
  autoAttackers: z.array(z.string()).default([]),
  mainThreat: z.string().nullable(),
  laneOpponent: z.string().nullable(),
  tanks: z.array(z.string()),
  enemies: z.array(EnemyThreat),
  tags: z.array(ThreatTag),
});
export type ThreatProfile = z.infer<typeof ThreatProfile>;

/** De dónde salen las estadísticas que respaldan la recomendación (para mostrarlo en la UI). */
export const MetaInfo = z.object({
  /** Parche de los datos usados. */
  patch: z.string(),
  /** Partidas de ese campeón/rol en ese parche. */
  games: z.number().int(),
  /** `true` si no había muestra suficiente del parche actual y se usó uno anterior. */
  fallback: z.boolean(),
  currentPatch: z.string(),
  /** Partidas que hay del parche actual (para el aviso de fallback). */
  currentGames: z.number().int(),
  /** Parche anterior que se sumó porque el actual no alcanzaba la muestra (siempre los dos últimos, nunca más); `null` si se usó uno solo. */
  alsoPatch: z.string().nullable().default(null),
  /** Perfil de la meta usado ("Builds (estándar)" o "High elo") y cómo se llama ("Builds (estándar) · Esmeralda+"). */
  profile: MetaProfile.default('standard'),
  profileName: z.string().default(''),
  profileLabel: z.string().default(''),
  /** Modo de la partida cuya meta se usó (`standard` en la Grieta; `aram`, `mayhem`, `urf` con meta propia). */
  mode: MetaProfile.default('standard'),
  /** Aviso cuando la build NO es del modo actual ("Build de la Grieta (no hay datos de este modo)"); `null` si es del modo. */
  modeNotice: z.string().nullable().default(null),
  /** `true` si el perfil pedido no tenía datos de este campeón y se usó el otro. */
  profileFallback: z.boolean().default(false),
  /** El otro perfil: cuántas partidas tiene y si su core es distinto (para el cartel "estándar vs alto elo"). */
  others: z
    .array(
      z.object({
        profile: MetaProfile,
        name: z.string(),
        games: z.number().int(),
        coreDiffers: z.boolean(),
        coreIds: z.array(z.number().int()).default([]),
      }),
    )
    .default([]),
});
export type MetaInfo = z.infer<typeof MetaInfo>;

/** Lo que elige el LLM: SOLO ids de la lista de candidatas con estadísticas (el server rechaza cualquier otro). */
export const ItemChoice = z.object({
  nextItemId: z.number().int(),
  /** Resto de la build en orden. */
  pathIds: z.array(z.number().int()).max(6),
  /** Máximo dos frases en es_MX, directo, sin relleno. */
  reason: z.string().min(5).max(320),
  confidence: z.number().min(0).max(1),
});
export type ItemChoice = z.infer<typeof ItemChoice>;

/** Cambio de recomendación para el historial ("min 14: cambió a Fuerza de la Naturaleza porque compraron …"). */
export const HistoryEntry = z.object({
  at: z.number(),
  fromId: z.number().int(),
  toId: z.number().int(),
  /** Motivo en es_MX ("Syndra compró Zhonya"). */
  because: z.string(),
  source: z.enum(['heuristic', 'llm']),
});
export type HistoryEntry = z.infer<typeof HistoryEntry>;

/** Cuántas partidas hay del parche actual para este campeón/rol contra la muestra mínima (para mostrar "Meta: 12/30"). */
export const MetaProgress = z.object({
  patch: z.string(),
  games: z.number().int(),
  minSample: z.number().int(),
});
export type MetaProgress = z.infer<typeof MetaProgress>;

export const RecommendationSource = z.enum(['heuristic', 'llm']);
export type RecommendationSource = z.infer<typeof RecommendationSource>;

/** Salida de la recomendación de ítems. Los ids siempre vienen de la lista de candidatos válidos. */
export const ItemRecommendation = z.object({
  nextItemId: z.number().int(),
  buyNowIds: z.array(z.number().int()),
  /** Visión: cambiar el amuleto (gratis) desde este nivel. El Guardián de control va en `buyExtraIds`. */
  vision: z.object({ trinketId: z.number().int(), level: z.number().int() }).nullable().optional(),
  /** Consumibles que entran con el oro que sobra (Guardián de control, Poción de vida). */
  buyExtraIds: z.array(z.number().int()).default([]),
  /** Oro que sobra después de todo lo de "Comprá ahora" (cuenta las recetas: no es la suma de precios). */
  leftover: z.number().min(0).nullable().optional(),
  /** Ítem a vender para hacer lugar (solo si el plan no entra en el inventario). */
  sellId: z.number().int().nullable().optional(),
  pathIds: z.array(z.number().int()),
  reason: z.string().max(400),
  confidence: z.number().min(0).max(1),
  source: RecommendationSource,
  /** Oro que falta para terminar `nextItemId` con el oro actual (0 si ya alcanza). */
  goldMissing: z.number().min(0),
  /** Oro total que cuesta terminarlo (ya descontados los componentes que tenés): para la barra de progreso. */
  completionCost: z.number().min(0),
  gameTime: z.number(),
  /** Estadísticas reales que respaldan la recomendación. `null`/ausente = solo heurística. */
  meta: MetaInfo.nullable().optional(),
  /** Avance de la meta (partidas / muestra mínima), también cuando todavía no alcanza. */
  metaProgress: MetaProgress.nullable().optional(),
  /** «Para vos»: este ítem te va mejor a vos que al promedio. */
  personal: PersonalBadge.nullable().optional(),
  /** Qué habilidad subir (punto sin gastar). */
  skill: SkillHint.nullable().optional(),
  /** Aviso aparte "te faltan botas" (no frena la build). `null` si ya tenés botas o todavía es temprano. */
  boots: z
    .object({
      itemId: z.number().int(),
      goldMissing: z.number().min(0),
      affordable: z.boolean(),
      /** Con el inventario lleno: qué vender para meter las botas. */
      sellId: z.number().int().nullable().optional(),
    })
    .nullable()
    .optional(),
  /** Build completa (6 ítems terminados): la tarjeta pasa a modo intercambio y no hay «próximo ítem». */
  complete: z.boolean().optional(),
  /** Mejor intercambio si mejora claramente contra la partida actual (vender `sellId`, comprar `buyId`). */
  swap: z
    .object({
      sellId: z.number().int(),
      buyId: z.number().int(),
      goldMissing: z.number().min(0),
      cost: z.number().min(0),
      refund: z.number().min(0),
      reason: z.string().max(300),
    })
    .nullable()
    .optional(),
  /** Build completa sin intercambio y con oro de sobra: consumibles que convienen (Guardián de control, elixir). */
  spare: z
    .object({ gold: z.number().min(0), itemIds: z.array(z.number().int()) })
    .nullable()
    .optional(),
  /** Aviso de desvío: "Compraste X en lugar de Y; siguiente: Z" o del camino de build ("primero terminá X"). */
  note: z.string().nullable().optional(),
  /** Etapa de la build: iniciales, core (1 a 3), botas o situacionales (ítems 4 a 6). */
  stage: z.enum(['starting', 'core', 'boots', 'situational']).optional(),
  coreIndex: z.number().int().nullable().optional(),
  /** Arquetipo del campeón ("ADC crítico") y de dónde sale el core (meta del parche o plantilla). */
  archetype: z.string().nullable().optional(),
  coreSource: z.enum(['meta', 'plantilla']).nullable().optional(),
  /** Si el primer ítem es una excepción defensiva, el texto que la explica. */
  exception: z.string().nullable().optional(),
  /** Ítems iniciales a comprar (solo en la etapa de iniciales). */
  startingIds: z.array(z.number().int()).optional(),
  /** Muestra de la meta detrás de la opción recomendada (`preliminary`: menos partidas que la mínima). */
  sample: z
    .object({
      games: z.number().int(),
      winrate: z.number().nullable(),
      minSample: z.number().int(),
      preliminary: z.boolean(),
    })
    .nullable()
    .optional(),
  /** Los tres pasos del core de la meta con su `n` (solo si el core salió de la meta). */
  coreSteps: z
    .array(
      z.object({
        itemId: z.number().int(),
        games: z.number().int(),
        winrate: z.number(),
        /** Proporción de compras en ese paso (0–1), `null` si no se conoce. */
        share: z.number().min(0).max(1).nullable().optional(),
        preliminary: z.boolean(),
      }),
    )
    .nullable()
    .optional(),
  bootsSource: z.enum(['meta', 'high_elo', 'plantilla']).nullable().optional(),
  /** Qué pasó con la IA para este estado: usada, esperando, innecesaria (una sola opción), fallida (con el motivo) o apagada. */
  ai: z
    .object({
      state: z.enum(['used', 'waiting', 'not_needed', 'failed', 'off']),
      message: z.string(),
      latencyMs: z.number().optional(),
      tokens: z.object({ prompt: z.number(), completion: z.number() }).optional(),
    })
    .nullable()
    .optional(),
  situationalSource: z.enum(['meta', 'plantilla']).nullable().optional(),
  /** Ranura (4 a 6) del ítem que se está eligiendo y las opciones que la meta muestra para ella, con su n y winrate. */
  slot: z.number().int().nullable().optional(),
  slotOptions: z
    .array(
      z.object({
        itemId: z.number().int(),
        games: z.number().int(),
        winrate: z.number(),
        share: z.number(),
        reliable: z.boolean(),
      }),
    )
    .nullable()
    .optional(),
});
export type ItemRecommendation = z.infer<typeof ItemRecommendation>;

export const RunePage = z.object({
  name: z.string(),
  primaryStyleId: z.number().int(),
  subStyleId: z.number().int(),
  /** 4 del árbol principal (clave + 3 filas) + 2 del secundario = 6. */
  selectedPerkIds: z.array(z.number().int()).length(6),
  /** 3 fragmentos de estadísticas. */
  statShardIds: z.array(z.number().int()).length(3),
});
export type RunePage = z.infer<typeof RunePage>;

export const PreGameRecommendation = z.object({
  championId: z.number().int(),
  championName: z.string(),
  opponentChampionId: z.number().int().nullable(),
  /** Rol para el que se calculó (asignado o el más jugado del campeón). */
  position: z.string(),
  runes: RunePage,
  /** De dónde salió la página: partidas de la meta que la respaldan, si se reparó (era inválida o no había datos) y el motivo. */
  runeSource: z.object({
    kind: z.enum(['meta', 'default']),
    games: z.number().int(),
    winrate: z.number().nullable(),
    repaired: z.boolean(),
    problems: z.array(z.string()),
    /** Cuántas páginas completas compitieron (el LLM elige entre ellas). */
    candidates: z.number().int(),
  }),
  /** Par recomendado tal cual (ids de hechizo) y ya acomodado en las teclas D/F según el setting `flashKey`. */
  summonerSpellIds: z.tuple([z.number().int(), z.number().int()]),
  spells: z.object({ spell1Id: z.number().int(), spell2Id: z.number().int() }),
  flashKey: z.enum(['D', 'F']),
  startingItemIds: z.array(z.number().int()),
  skillOrder: z.array(z.enum(['Q', 'W', 'E', 'R'])),
  /** Habilidades de los 3 primeros niveles de la meta. */
  skillStart: z.array(z.enum(['Q', 'W', 'E', 'R'])).default([]),
  /** «Para vos»: opciones (runa clave, hechizos, primer ítem, botas) con las que te va claramente mejor que al promedio. */
  personal: z.array(PersonalBadge).default([]),
  /** Build completa para verla en la tienda: bloques en orden. */
  itemSet: z.object({
    title: z.string(),
    blocks: z.array(z.object({ name: z.string(), itemIds: z.array(z.number().int()) })),
  }),
  reason: z.string(),
  source: RecommendationSource,
  /** Procedencia de los datos de la meta (parche, partidas, aviso de parche anterior). */
  meta: MetaInfo.nullable(),
  notes: z.array(z.string()).default([]),
});
export type PreGameRecommendation = z.infer<typeof PreGameRecommendation>;

/** Resultado de una importación al cliente (manual o automática). */
export const ImportResult = z.object({
  what: z.enum(['runes', 'spells', 'itemset', 'all']),
  ok: z.boolean(),
  /** Aviso visible: "Importé runas, hechizos e item set de Yone" o el motivo del fallo. */
  message: z.string(),
  auto: z.boolean(),
  /** Detalle por parte (para "Importar todo": qué salió bien y qué no). */
  parts: z
    .array(
      z.object({
        what: z.enum(['runes', 'spells', 'itemset']),
        ok: z.boolean(),
        message: z.string(),
        /** Solo en hechizos: lo que se pidió y lo que quedó en el cliente (D = `spell1Id`, F = `spell2Id`). */
        spells: z
          .object({
            requested: z.object({ d: z.number().int(), f: z.number().int() }),
            actual: z.object({ d: z.number().int(), f: z.number().int() }).nullable(),
          })
          .optional(),
      }),
    )
    .default([]),
  at: z.number(),
});
export type ImportResult = z.infer<typeof ImportResult>;
