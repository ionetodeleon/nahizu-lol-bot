import { z } from 'zod';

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
});
export type EnemyThreat = z.infer<typeof EnemyThreat>;

export const ThreatProfile = z.object({
  damage: z.object({ ad: z.number(), ap: z.number(), true: z.number() }),
  healing: z.number(),
  shields: z.number(),
  hardCc: z.number(),
  armor: z.number(),
  magicResist: z.number(),
  burstThreats: z.array(z.string()),
  critUsers: z.array(z.string()),
  mainThreat: z.string().nullable(),
  laneOpponent: z.string().nullable(),
  tanks: z.array(z.string()),
  enemies: z.array(EnemyThreat),
  tags: z.array(ThreatTag),
});
export type ThreatProfile = z.infer<typeof ThreatProfile>;

export const RecommendationSource = z.enum(['heuristic', 'llm']);
export type RecommendationSource = z.infer<typeof RecommendationSource>;

/** Salida de la recomendación de ítems. Los ids siempre vienen de la lista de candidatos válidos. */
export const ItemRecommendation = z.object({
  nextItemId: z.number().int(),
  buyNowIds: z.array(z.number().int()),
  pathIds: z.array(z.number().int()),
  reason: z.string().max(400),
  confidence: z.number().min(0).max(1),
  source: RecommendationSource,
  /** Oro que falta para terminar `nextItemId` con el oro actual (0 si ya alcanza). */
  goldMissing: z.number().min(0),
  /** Oro total que cuesta terminarlo (ya descontados los componentes que tenés): para la barra de progreso. */
  completionCost: z.number().min(0),
  gameTime: z.number(),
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
  opponentChampionId: z.number().int().nullable(),
  runes: RunePage,
  summonerSpellIds: z.tuple([z.number().int(), z.number().int()]),
  startingItemIds: z.array(z.number().int()),
  skillOrder: z.array(z.enum(['Q', 'W', 'E', 'R'])),
  reason: z.string(),
  source: RecommendationSource,
});
export type PreGameRecommendation = z.infer<typeof PreGameRecommendation>;
