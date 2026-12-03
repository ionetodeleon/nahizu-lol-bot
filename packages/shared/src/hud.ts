import { z } from 'zod';

/**
 * HUD personalizable (v4-2). Un widget es una pieza opcional del HUD; el próximo ítem, «Comprá ahora» y la habilidad a subir
 * NUNCA se pueden apagar. Cada widget vive en una zona de prioridad: `main` (siempre a la vista, en este orden de arriba abajo) o
 * `dock` (las pestañas de lo secundario). Reordenar solo se puede DENTRO de la zona: así ningún preset rompe el HUD sin scroll.
 */
export const HUD_STAGES = ['select', 'game', 'end'] as const;
export type HudStage = (typeof HUD_STAGES)[number];
export const HUD_MODES = ['rift', 'aram', 'arena'] as const;
export type HudMode = (typeof HUD_MODES)[number];
export const HUD_PRESET_NAMES = ['simple', 'full', 'custom'] as const;
export type HudPresetName = (typeof HUD_PRESET_NAMES)[number];

export interface HudWidgetDef {
  id: string;
  label: string;
  zone: 'main' | 'dock';
  /** En qué etapas existe. */
  stages: readonly HudStage[];
  /** Entra en el preset «Simple». */
  simple?: boolean;
  /** Solo tiene sentido en estos modos (si no se dice, en todos). */
  modes?: readonly HudMode[];
}

/** El orden de esta lista es el orden por defecto dentro de cada zona. */
export const HUD_WIDGETS = [
  // Etapa «partida»
  { id: 'objectives', label: 'Timers de objetivos', zone: 'main', stages: ['game'], simple: true },
  { id: 'power', label: 'Ventana de poder', zone: 'main', stages: ['game'] },
  { id: 'enemies', label: 'Enemigos y amenazas', zone: 'main', stages: ['game'] },
  {
    id: 'aug',
    label: 'Aumentos',
    zone: 'dock',
    stages: ['game'],
    simple: true,
    modes: ['arena', 'aram'],
  },
  { id: 'avisos', label: 'Avisos y visión', zone: 'dock', stages: ['game'] },
  { id: 'build', label: 'Detalle de la build', zone: 'dock', stages: ['game'] },
  { id: 'duo', label: 'Dúo', zone: 'dock', stages: ['game'] },
  { id: 'picos', label: 'Picos de poder', zone: 'dock', stages: ['game'] },
  { id: 'matchup', label: 'Matchup', zone: 'dock', stages: ['game'], modes: ['rift'] },
  { id: 'jungla', label: 'Ruta de jungla', zone: 'dock', stages: ['game'], modes: ['rift'] },
  { id: 'voz', label: 'Voz y timers de hechizos', zone: 'dock', stages: ['game'] },
  // Etapa «selección de campeón»
  { id: 'sel-draft', label: 'Consejos del draft', zone: 'main', stages: ['select'], simple: true },
  { id: 'sel-matchup', label: 'Matchup', zone: 'main', stages: ['select'], modes: ['rift'] },
  { id: 'sel-scouting', label: 'Scouting de rivales', zone: 'main', stages: ['select'] },
  { id: 'sel-jungla', label: 'Ruta de jungla', zone: 'main', stages: ['select'], modes: ['rift'] },
  { id: 'sel-aug', label: 'Aumentos', zone: 'main', stages: ['select'], modes: ['arena'] },
  // Etapa «fin de partida»
  { id: 'end-errors', label: 'Errores y foco', zone: 'main', stages: ['end'], simple: true },
  { id: 'end-progress', label: 'Progreso entre partidas', zone: 'main', stages: ['end'] },
  { id: 'end-share', label: 'Tarjeta para compartir', zone: 'main', stages: ['end'], simple: true },
] as const satisfies readonly HudWidgetDef[];
export type HudWidgetId = (typeof HUD_WIDGETS)[number]['id'];

const IDS = HUD_WIDGETS.map((w) => w.id) as [string, ...string[]];
const WidgetIdSchema = z.enum(IDS);

/** Lo que el usuario cambió en «Personalizado» para una etapa y un modo. */
export const HudSlot = z.object({
  /** Apagados. */
  hidden: z.array(WidgetIdSchema).max(40).default([]),
  /** Orden elegido (los que falten van al final en su orden por defecto). */
  order: z.array(WidgetIdSchema).max(40).default([]),
});
export type HudSlot = z.infer<typeof HudSlot>;

export const HudCustom = z.record(z.string(), HudSlot);
export type HudCustom = z.infer<typeof HudCustom>;

export const slotKey = (mode: HudMode, stage: HudStage): string => `${mode}:${stage}`;

/** Modo del HUD a partir del modo de juego de la Live API (`CHERRY` = Arena, `ARAM`/`KIWI` = ARAM; el resto, la Grieta). */
export function hudModeOf(gameMode: string | null | undefined): HudMode {
  if (gameMode === 'CHERRY') return 'arena';
  if (gameMode === 'ARAM' || gameMode === 'KIWI') return 'aram';
  return 'rift';
}

const defOf = (id: string): HudWidgetDef => HUD_WIDGETS.find((w) => w.id === id)!;

/** Widgets que existen para una etapa y un modo, en su orden por defecto. */
export function widgetsFor(mode: HudMode, stage: HudStage): HudWidgetDef[] {
  return (HUD_WIDGETS as readonly HudWidgetDef[]).filter(
    (w) => w.stages.includes(stage) && (!w.modes || w.modes.includes(mode)),
  );
}

export interface ResolvedHud {
  /** Widgets visibles, ya en el orden final (zona `main` y `dock` mezcladas, pero cada zona conserva su orden relativo). */
  visible: HudWidgetId[];
  has(id: string): boolean;
  /** Posición dentro de su zona (para ordenar). */
  rank(id: string): number;
}

/**
 * Qué se muestra y en qué orden. «Completo» = todo; «Simple» = lo esencial (`simple: true`); «Personalizado» = lo del usuario
 * (sin nada guardado, empieza como «Completo»).
 */
export function resolveHud(
  preset: HudPresetName,
  custom: HudCustom | undefined,
  mode: HudMode,
  stage: HudStage,
): ResolvedHud {
  const all = widgetsFor(mode, stage);
  let hidden = new Set<string>();
  let order: string[] = [];
  if (preset === 'simple') hidden = new Set(all.filter((w) => !w.simple).map((w) => w.id));
  else if (preset === 'custom') {
    const slot = custom?.[slotKey(mode, stage)];
    hidden = new Set(slot?.hidden ?? []);
    order = slot?.order ?? [];
  }
  const rank = new Map<string, number>();
  for (const zone of ['main', 'dock'] as const) {
    const inZone = all.filter((w) => w.zone === zone).map((w) => w.id as string);
    const ordered = [
      ...order.filter((id) => inZone.includes(id)),
      ...inZone.filter((id) => !order.includes(id)),
    ];
    ordered.forEach((id, i) => rank.set(id, i));
  }
  const visible = all
    .filter((w) => !hidden.has(w.id))
    .sort(
      (a, b) =>
        (a.zone === b.zone ? 0 : a.zone === 'main' ? -1 : 1) || rank.get(a.id)! - rank.get(b.id)!,
    )
    .map((w) => w.id as HudWidgetId);
  return {
    visible,
    has: (id) => visible.includes(id as HudWidgetId),
    rank: (id) => rank.get(id) ?? 99,
  };
}

/** Mueve `id` a la posición de `target` dentro de la misma zona; devuelve el orden nuevo (o `null` si no son de la misma zona). */
export function reorder(
  current: readonly string[],
  mode: HudMode,
  stage: HudStage,
  id: string,
  target: string,
): string[] | null {
  const a = defOf(id);
  const b = defOf(target);
  if (!a || !b || a.zone !== b.zone || id === target) return null;
  const all = widgetsFor(mode, stage);
  const zone = all.filter((w) => w.zone === a.zone).map((w) => w.id as string);
  const base = [
    ...current.filter((x) => zone.includes(x)),
    ...zone.filter((x) => !current.includes(x)),
  ];
  const from = base.indexOf(id);
  const to = base.indexOf(target);
  if (from < 0 || to < 0) return null;
  base.splice(from, 1);
  base.splice(to, 0, id);
  return base;
}
