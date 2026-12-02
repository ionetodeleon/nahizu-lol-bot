import raw from './vision-thresholds.json';

export interface VisionThreshold {
  wardFromMin: number;
  trinketLevel: number;
  trinket: number;
}
export const VISION_THRESHOLDS: {
  default: VisionThreshold;
  positions: Record<string, VisionThreshold>;
} = raw;

/** Amuletos de visión que se pueden sugerir (Data Dragon). */
export const STEALTH_WARD_ID = 3340;
export const FARSIGHT_ID = 3363;
export const ORACLE_LENS_ID = 3364;
export const CONTROL_WARD = 2055;

export interface VisionPlan {
  /** Sugerir un Guardián de control con el oro que sobre al volver a base. */
  wantWard: boolean;
  /** Cambiar el amuleto (gratis): `null` si no toca o ya lo hiciste. */
  trinket: { id: number; level: number } | null;
}

/**
 * Recordatorios de visión por posición: Guardián de control desde el minuto `wardFromMin` si no tenés uno y amuleto nuevo (Alteración de visión o Lente
 * oráculo) desde el nivel `trinketLevel` mientras tengas el básico. Sin posición se usan los umbrales por defecto. Apagable: con `enabled` falso no pide nada.
 */
export function visionPlan(o: {
  position: string;
  gameTime: number;
  level: number;
  ownedIds: ReadonlySet<number>;
  enabled: boolean;
}): VisionPlan {
  if (!o.enabled) return { wantWard: false, trinket: null };
  const t = VISION_THRESHOLDS.positions[o.position.toLowerCase()] ?? VISION_THRESHOLDS.default;
  const hasControl = o.ownedIds.has(CONTROL_WARD);
  const upgraded = o.ownedIds.has(FARSIGHT_ID) || o.ownedIds.has(ORACLE_LENS_ID);
  return {
    wantWard: o.gameTime >= t.wardFromMin * 60 && !hasControl,
    trinket:
      o.level >= t.trinketLevel && o.ownedIds.has(STEALTH_WARD_ID) && !upgraded
        ? { id: t.trinket, level: t.trinketLevel }
        : null,
  };
}
