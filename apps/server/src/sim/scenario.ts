import fs from 'node:fs';
import path from 'node:path';
import { z } from 'zod';

/**
 * Escenario del simulador (`fixtures/scenarios/*.json`): una partida y/o un champ select descritos en pocas líneas, a mano.
 * No es una grabación: es lo mínimo para reproducir una situación ("Samira con Botas del Berserker", "Pyke atrasado vs Pyke adelantado"…).
 */
export const Position = z.enum(['top', 'jungle', 'middle', 'bottom', 'utility']);
export type Position = z.infer<typeof Position>;

const Unit = z.object({
  /** Id de Data Dragon ("Samira", "LeeSin") o nombre ("Lee Sin"). */
  champion: z.string(),
  position: Position.optional(),
});
export type Unit = z.infer<typeof Unit>;

/** Estado de un jugador: lo que no se nombra queda como estaba en el cuadro anterior. */
export const PlayerPatch = z.object({
  level: z.number().int().min(1).max(18).optional(),
  kills: z.number().int().min(0).optional(),
  deaths: z.number().int().min(0).optional(),
  assists: z.number().int().min(0).optional(),
  cs: z.number().int().min(0).optional(),
  /** Inventario COMPLETO (ids de ítem), no solo lo nuevo. */
  items: z.array(z.number().int()).max(7).optional(),
  dead: z.boolean().optional(),
});
export type PlayerPatch = z.infer<typeof PlayerPatch>;

export const Frame = z.object({
  /** Segundos de partida. */
  t: z.number().min(0),
  gold: z.number().min(0).optional(),
  me: PlayerPatch.optional(),
  /** Por índice (mismo orden que `allies`/`enemies`); `null` = sin cambios. */
  allies: z.array(PlayerPatch.nullable()).max(4).optional(),
  enemies: z.array(PlayerPatch.nullable()).max(5).optional(),
  note: z.string().optional(),
});
export type Frame = z.infer<typeof Frame>;

export const ChampSelectStep = z.object({
  /** Segundos desde que arranca el champ select. */
  atSec: z.number().min(0),
  /** Campeón que estás pasando por encima (hover) o ya bloqueaste. */
  me: z.string().optional(),
  locked: z.boolean().optional(),
  /** Campeones de los aliados (mismo orden que `allies`); '' = todavía no eligió. */
  allies: z.array(z.string()).max(4).optional(),
  /** Campeones de los enemigos que ya se ven; '' = oculto. */
  enemies: z.array(z.string()).max(5).optional(),
  bans: z.array(z.string()).max(10).optional(),
  phase: z.string().optional(),
});
export type ChampSelectStep = z.infer<typeof ChampSelectStep>;

/** Lo que el test automático comprueba del escenario (cada uno es un bug que se reportó). */
export const Expectation = z.object({
  /** Se evalúa en el cuadro de partida más cercano a este segundo. */
  at: z.number().min(0),
  /** El próximo ítem recomendado es uno de estos. */
  next: z.array(z.number().int()).optional(),
  /** El próximo ítem NO es ninguno de estos. */
  notNext: z.array(z.number().int()).optional(),
  stage: z.enum(['starting', 'core', 'boots', 'situational']).optional(),
  /** `true` = tiene que avisar que faltan botas; `false` = no tiene que avisarlo (ya las tenés). */
  bootsHint: z.boolean().optional(),
  /** Rival que tiene que figurar como amenaza principal ('' = ninguno). */
  mainThreat: z.string().optional(),
  /** Enemigos que NO pueden figurar como amenaza principal. */
  notThreat: z.array(z.string()).optional(),
  /** Cantidad de veces que cambió el próximo ítem entre el cuadro anterior y este (para detectar saltos). */
  maxNextChanges: z.number().int().optional(),
  /** Cantidad de eventos de cada tipo acumulados hasta ese segundo (`enemy_item_sold: 1`): detecta ventas falsas y eventos de más. */
  eventCount: z.record(z.string(), z.number().int()).optional(),
  /** Cantidad de opciones de ranura (4–6) que muestra la tarjeta, como mínimo. */
  minSlotOptions: z.number().int().optional(),
  /** `true` = la build está completa (modo intercambios, sin «próximo ítem»). */
  complete: z.boolean().optional(),
  /** `true` = tiene que sugerir un intercambio; `false` = «Build completa ✓» sin cambios. */
  swap: z.boolean().optional(),
  /** El intercambio vende uno de estos / compra uno de estos. */
  swapSell: z.array(z.number().int()).optional(),
  swapBuy: z.array(z.number().int()).optional(),
  /** Ningún aviso puede pedir vender estos ítems (el amuleto no ocupa lugar). */
  neverSell: z.array(z.number().int()).optional(),
  /** Perfil de la meta con el que se arma la recomendación. */
  profile: z.enum(['standard', 'high_elo']).optional(),
  note: z.string().optional(),
});
export type Expectation = z.infer<typeof Expectation>;

export const SimScenario = z.object({
  name: z.string().regex(/^[\w-]+$/),
  title: z.string(),
  description: z.string().optional(),
  /** Qué punto del feedback reproduce ("feedback #2, punto 1"). */
  bug: z.string().optional(),
  me: Unit.extend({ spells: z.tuple([z.string(), z.string()]).optional() }),
  allies: z.array(Unit).max(4).default([]),
  enemies: z.array(Unit).max(5).default([]),
  champSelect: z.object({ steps: z.array(ChampSelectStep).min(1) }).optional(),
  game: z
    .object({
      mode: z.string().default('CLASSIC'),
      /** Aumentos que «informa» la Live API en este escenario (Arena / ARAM Caos). Sin esto la API no los da y la app muestra la tier list. */
      augments: z
        .object({
          chosen: z.array(z.number().int()).default([]),
          offered: z.array(z.number().int()).default([]),
        })
        .optional(),
      frames: z.array(Frame).min(1),
      /** Eventos de la Live API (`DragonKill`, `InhibKilled`…): aparecen cuando `t` ≤ al tiempo simulado. */
      events: z
        .array(
          z.object({
            t: z.number().min(0),
            name: z.string(),
            data: z.record(z.string(), z.unknown()).default({}),
          }),
        )
        .default([]),
    })
    .optional(),
  expect: z.array(Expectation).default([]),
  /** Cuántas veces puede "volver atrás" el próximo ítem (A→B→A) durante la partida. Por defecto 0. */
  maxFlipFlops: z.number().int().min(0).default(0),
  /** Perfil de la meta con el que se prueba (el chequeo automático). En el simulador en vivo se cambia desde la tarjeta. */
  metaProfile: z.enum(['standard', 'high_elo']).default('standard'),
});
export type SimScenario = z.infer<typeof SimScenario>;

export interface ScenarioInfo {
  name: string;
  title: string;
  description?: string | undefined;
  bug?: string | undefined;
}

export function parseScenario(json: unknown): SimScenario {
  return SimScenario.parse(json);
}

export function listScenarios(dir: string): ScenarioInfo[] {
  let files: string[];
  try {
    files = fs.readdirSync(dir).filter((f) => f.endsWith('.json'));
  } catch {
    return [];
  }
  return files.sort().flatMap((f) => {
    try {
      const s = parseScenario(JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')));
      return [{ name: s.name, title: s.title, description: s.description, bug: s.bug }];
    } catch {
      return [];
    }
  });
}

export function loadSimScenario(dir: string, name: string): SimScenario {
  if (!/^[\w-]+$/.test(name)) throw new Error(`Nombre de escenario inválido: ${name}`);
  return parseScenario(JSON.parse(fs.readFileSync(path.join(dir, `${name}.json`), 'utf8')));
}
