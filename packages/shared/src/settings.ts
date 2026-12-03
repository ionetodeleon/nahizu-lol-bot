import { z } from 'zod';
import { HUD_PRESET_NAMES, HudCustom } from './hud';
import { SrProfile } from './meta-profile';

/** Plataformas de Riot y su región de routing (para match-v5 / account-v1). */
export const PLATFORM_ROUTING = {
  br1: 'americas',
  la1: 'americas',
  la2: 'americas',
  na1: 'americas',
  euw1: 'europe',
  eun1: 'europe',
  tr1: 'europe',
  ru: 'europe',
  jp1: 'asia',
  kr: 'asia',
  oc1: 'sea',
  ph2: 'sea',
  sg2: 'sea',
  th2: 'sea',
  tw2: 'sea',
  vn2: 'sea',
} as const;
export type Platform = keyof typeof PLATFORM_ROUTING;
export type RoutingRegion = (typeof PLATFORM_ROUTING)[Platform];
export const PLATFORMS = Object.keys(PLATFORM_ROUTING) as [Platform, ...Platform[]];
export const PlatformSchema = z.enum(PLATFORMS);

/** Campos de los settings, sin defaults (los usa también el parche, que NO debe rellenar lo que no viene). */
const fields = {
  region: PlatformSchema,
  flashKey: z.enum(['D', 'F']),
  autoImport: z.boolean(),
  hotkeys: z.record(z.string(), z.string()),
  metaProfile: SrProfile,
  skillReminder: z.boolean(),
  personalBuild: z.boolean(),
  lanAccess: z.boolean(),
  visionReminders: z.boolean(),
  antiTilt: z.boolean(),
  powerWindows: z.boolean(),
  telemetry: z.boolean(),
  hudPreset: z.enum(HUD_PRESET_NAMES),
  hudCustom: HudCustom,
  onboarded: z.boolean(),
  tipsSeen: z.array(z.string().max(40)).max(60),
  newsSeen: z.array(z.string().max(40)).max(60),
  tiltLosses: z.number().int().min(2).max(10),
  tiltHours: z.number().min(1).max(12),
  tiltIgnoredDay: z.string().nullable(),
  lanIp: z.string().nullable(),
};

/** Settings persistentes del usuario (se guardan en `data/settings.json`). */
export const Settings = z.object({
  /** Plataforma de Riot (LAS = `la2`). Alimenta al cliente de la API. */
  region: fields.region.default('la2'),
  /** Tecla donde va Destello: la recomendación de hechizos lo respeta. */
  flashKey: fields.flashKey.default('D'),
  /** Importar runas/hechizos/item set solo al bloquear campeón. */
  autoImport: fields.autoImport.default(false),
  /** Hotkeys (acción → tecla), para el backlog. */
  hotkeys: fields.hotkeys.default({}),
  /** Qué meta se muestra: "Builds (estándar)" (por defecto) o "High elo". */
  metaProfile: fields.metaProfile.default('standard'),
  /** Aviso de qué habilidad subir al tener puntos sin gastar. */
  skillReminder: fields.skillReminder.default(true),
  /** Build personal: bajar mis partidas ranked al terminar cada partida y mostrar «Para vos». */
  personalBuild: fields.personalBuild.default(true),
  /** Acceso desde la red local (el celular como segundo monitor). Apagado por defecto. */
  lanAccess: fields.lanAccess.default(false),
  /** Recordatorios de visión: Guardián de control y amuleto nuevo. */
  visionReminders: fields.visionReminders.default(true),
  /** Ventanas de poder («Tradeá» / «Jugá seguro») y picos de poder de todos: experimental y APAGADO por defecto (las políticas de Riot no permiten avisos de «power spike»). */
  powerWindows: fields.powerWindows.default(false),
  /** Métricas anónimas (solo contadores, sin Riot ID ni datos personales) para mejorar la app. Se pueden apagar. */
  telemetry: fields.telemetry.default(true),
  /** HUD: «simple» (usuarios nuevos), «full» (todo) o «custom» (lo que elegiste en Configuración). */
  hudPreset: fields.hudPreset.default('simple'),
  /** HUD personalizado por etapa y modo (`rift:game`, `aram:select`…). */
  hudCustom: fields.hudCustom.default({}),
  /** Ya vio la introducción de primera vez. */
  onboarded: fields.onboarded.default(false),
  /** Burbujas de ayuda ya vistas (una por pantalla, no vuelven). */
  tipsSeen: fields.tipsSeen.default([]),
  /** «Novedades» (mini-tour por versión) ya vistas: una marca por versión. */
  newsSeen: fields.newsSeen.default([]),
  /** Anti-tilt: sugerir una pausa tras varias derrotas o mucho tiempo jugando (nunca en partida). */
  antiTilt: fields.antiTilt.default(true),
  /** Derrotas seguidas que disparan el aviso. */
  tiltLosses: fields.tiltLosses.default(3),
  /** Horas jugando seguido que disparan el aviso. */
  tiltHours: fields.tiltHours.default(3),
  /** Día (`YYYY-MM-DD`) en que el usuario eligió «Ignorar por hoy». */
  tiltIgnoredDay: fields.tiltIgnoredDay.default(null),
  /** IP de la red local a usar (si hay más de una); `null` = la mejor. */
  lanIp: fields.lanIp.default(null),
});
export type Settings = z.infer<typeof Settings>;

/** Cambios parciales: solo claves conocidas (cualquier otra se rechaza) y SIN defaults: lo que no viene no se toca. */
export const SettingsPatch = z.object(fields).partial().strict();
export type SettingsPatch = z.infer<typeof SettingsPatch>;

export const DEFAULT_SETTINGS: Settings = Settings.parse({});

export function routingFor(platform: Platform): RoutingRegion {
  return PLATFORM_ROUTING[platform];
}
