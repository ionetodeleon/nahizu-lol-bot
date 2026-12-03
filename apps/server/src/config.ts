import fs from 'node:fs';
import { parseRiotLimits, type RiotLimits } from './riot/limiter';
import path from 'node:path';
import {
  PlatformSchema,
  TIERS,
  isModeProfile,
  type ModeProfile,
  type Platform,
  type Tier,
} from '@lolcoach/shared';
import { z } from 'zod';

const boolish = z
  .enum(['0', '1', 'true', 'false', ''])
  .default('0')
  .transform((v) => v === '1' || v === 'true');

/** "aram=0.2, urf=0.05" → { aram: 0.2, urf: 0.05 } (solo modos conocidos, partes entre 0 y 1). */
export function parseModeShares(v: string): Partial<Record<ModeProfile, number>> {
  const out: Partial<Record<ModeProfile, number>> = {};
  for (const part of v.split(',')) {
    const [k, n] = part.split('=').map((x) => x.trim());
    const share = Number(n);
    if (k && isModeProfile(k) && Number.isFinite(share) && share > 0) out[k] = Math.min(1, share);
  }
  return out;
}

/** Lista separada por comas: "la2, kr" → ['la2', 'kr'] (vacíos descartados). */
const csv = z
  .string()
  .default('')
  .transform((v) =>
    v
      .split(',')
      .map((x) => x.trim())
      .filter(Boolean),
  );

const emptyToUndefined = (v: unknown) => (typeof v === 'string' && v.trim() === '' ? undefined : v);

const EnvSchema = z.object({
  PORT: z.coerce.number().int().default(4000),
  HOST: z.string().default('127.0.0.1'),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  DATA_DIR: z.string().default('./data'),
  WEB_ORIGIN: z.string().default('http://localhost:3000'),
  MOCK: boolish,
  MOCK_SCENARIO: z.string().default('yone-mid-vs-ap'),
  MOCK_SPEED: z.coerce.number().positive().default(1),
  MOCK_LOOP: boolish,
  /** Data Dragon desde `fixtures/ddragon` (sin internet, datos fijos). Lo prende `pnpm dev:mock`. */
  DDRAGON_OFFLINE: boolish,
  /** Simulador (`pnpm dev:mock`): escenarios de `fixtures/scenarios` con controles en `/dev`. Implica MOCK. */
  SIM: boolish,
  SCENARIOS_DIR: z.string().default('fixtures/scenarios'),
  FIXTURES_DIR: z.string().default('fixtures'),
  LIVE_CLIENT_PORT: z.coerce.number().int().default(2999),
  LOL_LOCKFILE_PATH: z.string().default('C:\\Riot Games\\League of Legends\\lockfile'),
  DDRAGON_LOCALE: z.string().default('es_MX'),
  RIOT_API_KEY: z.preprocess(emptyToUndefined, z.string().optional()),
  RIOT_PLATFORM: PlatformSchema.default('la2'),
  RIOT_REGION: z.string().default('americas'),
  /** Ventanas de la API de Riot: `pedidos/segundos,…` (por defecto las de la key personal con margen). */
  RIOT_LIMITS: z.string().optional(),
  // --- Meta data (pnpm meta:collect) ---
  META_PLATFORMS: csv.pipe(z.array(PlatformSchema)),
  META_TIERS: csv.pipe(z.array(z.enum(['challenger', 'grandmaster', 'master']))),
  /** Perfil "Builds (estándar)": desde qué liga (por defecto Esmeralda) y de qué regiones se muestrea. */
  META_STANDARD_MIN_TIER: z.enum(TIERS).default('EMERALD'),
  META_STANDARD_PLATFORMS: csv.pipe(z.array(PlatformSchema)),
  /** Perfil "High elo": regiones (Master+). */
  META_HIGH_ELO_PLATFORMS: csv.pipe(z.array(PlatformSchema)),
  /** Parte del presupuesto de partidas que va al perfil High elo (0 a 1). */
  META_HIGH_ELO_SHARE: z.coerce.number().min(0).max(1).default(0.25),
  /** Reparto del esfuerzo entre modos: "aram=0.2,mayhem=0.08,urf=0.05,arena=0.08" (la Grieta es el resto). Vacío o "0" = solo la Grieta. */
  META_MODE_SHARE: z
    .string()
    .default('aram=0.2,mayhem=0.08,urf=0.05,arena=0.08')
    .transform((v) => parseModeShares(v)),
  /** Colas que se consideran ACTIVAS (por `queues:list` del cliente): su modo nunca se saltea, se busca con presupuesto fijo en cada corrida. Hoy: 2400 (ARAM: Caos) y 1740 (Arena). */
  META_ACTIVE_QUEUES: z
    .string()
    .default('2400,1740')
    .transform((v) =>
      v
        .split(/[\s,]+/)
        .map(Number)
        .filter((n) => Number.isInteger(n) && n > 0),
    ),
  /** Semillas extra para los modos (jugadores que sabés que juegan Caos): "la2:<puuid>,la2:<puuid>". */
  META_EXTRA_SEEDS: z.string().default(''),
  /** Cuántos jugadores de ARAM se revisan como máximo por plataforma buscando un modo activo sin partidas. */
  META_HUNT_PLAYERS: z.coerce.number().int().min(10).max(5000).default(300),
  /** Cuántas de TUS partidas ranked se bajan para la build personal. */
  ME_MATCHES: z.coerce.number().int().min(10).max(500).default(200),
  META_CHAMPIONS: csv,
  META_MIN_SAMPLE: z.coerce.number().int().min(1).default(30),
  META_MATCHES_PER_PLAYER: z.coerce.number().int().min(1).max(100).default(20),
  META_MAX_AGE_DAYS: z.coerce.number().int().min(1).max(60).default(14),
  /** Descargar la meta compartida (agregados publicados por `pnpm meta:publish`) al iniciar. Se ignora sola en instalaciones que recolectan datos propios. */
  META_IMPORT: z
    .enum(['0', '1', 'true', 'false', ''])
    .default('1')
    .transform((v) => v !== '0' && v !== 'false'),
  META_SYNC_URL: z
    .string()
    .url()
    .default('https://github.com/ionetodeleon/nahizu-lol-bot-releases/releases/download/meta'),
  LLM_BASE_URL: z.string().url().default('https://api.groq.com/openai/v1'),
  LLM_API_KEY: z.preprocess(emptyToUndefined, z.string().optional()),
  LLM_MODEL: z.string().default('openai/gpt-oss-120b'),
  /** Opcionales: USD por millón de tokens, para loguear el costo estimado por partida. */
  LLM_PRICE_INPUT_PER_M: z.preprocess(emptyToUndefined, z.coerce.number().min(0).optional()),
  LLM_PRICE_OUTPUT_PER_M: z.preprocess(emptyToUndefined, z.coerce.number().min(0).optional()),
});

export interface Config {
  port: number;
  host: string;
  logLevel: z.infer<typeof EnvSchema>['LOG_LEVEL'];
  dataDir: string;
  webOrigin: string;
  mock: boolean;
  mockScenario: string;
  /** Multiplicador de velocidad de la reproducción (2 = el doble de rápido). */
  mockSpeed: number;
  mockLoop: boolean;
  ddragonOffline: boolean;
  sim: boolean;
  scenariosDir: string;
  fixturesDir: string;
  liveClientPort: number;
  lockfilePath: string;
  ddragonLocale: string;
  riotApiKey: string | undefined;
  /** Plataforma inicial (los settings guardados la pisan). */
  riotPlatform: Platform;
  riotRegion: string;
  riotLimits: RiotLimits;
  /** Partidas propias a bajar (build personal). */
  personalMatches: number;
  meta: {
    platforms: Platform[];
    tiers: Array<'challenger' | 'grandmaster' | 'master'>;
    /** Nombres o ids tal cual los escribió el usuario (se resuelven contra Data Dragon). Vacío = todos. */
    champions: string[];
    minSample: number;
    matchesPerPlayer: number;
    maxAgeDays: number;
    standardMinTier: Tier;
    standardPlatforms: Platform[];
    highEloPlatforms: Platform[];
    highEloShare: number;
    /** Parte de los jugadores dedicada a cada modo (ARAM, Caos, URF). */
    modeShares: Partial<Record<ModeProfile, number>>;
    activeQueues: number[];
    extraSeeds: Array<{ platform: string; puuid: string }>;
    huntPlayers: number;
  };
  /** Meta compartida: descarga de agregados publicados (sin key de Riot). */
  metaSync: { enabled: boolean; baseUrl: string };
  /** Endpoint OpenAI-compatible (Groq por defecto). */
  llmBaseUrl: string;
  /** Sin key la app funciona solo con la heurística. */
  llmApiKey: string | undefined;
  llmModel: string;
  llmPrice: { input: number; output: number } | undefined;
}

/** Sube desde `start` hasta encontrar `pnpm-workspace.yaml` (raíz del monorepo). Si no hay, devuelve `start`. */
export function findRepoRoot(start: string = process.cwd()): string {
  let dir = path.resolve(start);
  for (;;) {
    if (fs.existsSync(path.join(dir, 'pnpm-workspace.yaml'))) return dir;
    const parent = path.dirname(dir);
    if (parent === dir) return path.resolve(start);
    dir = parent;
  }
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const parsed = EnvSchema.safeParse(env);
  if (!parsed.success) {
    const detail = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
    throw new Error(`Configuración inválida (.env): ${detail}`);
  }
  const e = parsed.data;
  return {
    port: e.PORT,
    host: e.HOST,
    logLevel: e.LOG_LEVEL,
    // Relativo → contra la raíz del repo (no contra el cwd, que cambia según cómo se lance el comando).
    dataDir: path.resolve(findRepoRoot(), e.DATA_DIR),
    webOrigin: e.WEB_ORIGIN,
    mock: e.MOCK || e.SIM,
    mockScenario: e.MOCK_SCENARIO,
    mockSpeed: e.MOCK_SPEED,
    mockLoop: e.MOCK_LOOP,
    ddragonOffline: e.DDRAGON_OFFLINE,
    sim: e.SIM,
    scenariosDir: path.resolve(findRepoRoot(), e.SCENARIOS_DIR),
    fixturesDir: path.resolve(findRepoRoot(), e.FIXTURES_DIR),
    liveClientPort: e.LIVE_CLIENT_PORT,
    lockfilePath: e.LOL_LOCKFILE_PATH,
    ddragonLocale: e.DDRAGON_LOCALE,
    riotApiKey: e.RIOT_API_KEY,
    riotPlatform: e.RIOT_PLATFORM,
    riotRegion: e.RIOT_REGION,
    riotLimits: parseRiotLimits(e.RIOT_LIMITS),
    personalMatches: e.ME_MATCHES,
    meta: {
      platforms: e.META_PLATFORMS.length > 0 ? e.META_PLATFORMS : ['la2'],
      tiers: e.META_TIERS.length > 0 ? e.META_TIERS : ['challenger', 'grandmaster', 'master'],
      champions: e.META_CHAMPIONS,
      minSample: e.META_MIN_SAMPLE,
      matchesPerPlayer: e.META_MATCHES_PER_PLAYER,
      maxAgeDays: e.META_MAX_AGE_DAYS,
      standardMinTier: e.META_STANDARD_MIN_TIER,
      standardPlatforms:
        e.META_STANDARD_PLATFORMS.length > 0
          ? e.META_STANDARD_PLATFORMS
          : (['la2', 'na1', 'euw1', 'kr'] as Platform[]),
      highEloPlatforms:
        e.META_HIGH_ELO_PLATFORMS.length > 0
          ? e.META_HIGH_ELO_PLATFORMS
          : (['la2', 'na1', 'kr'] as Platform[]),
      highEloShare: e.META_HIGH_ELO_SHARE,
      modeShares: e.META_MODE_SHARE,
      activeQueues: e.META_ACTIVE_QUEUES,
      extraSeeds: e.META_EXTRA_SEEDS.split(/[\s,]+/)
        .map((x) => x.split(':'))
        .filter((x): x is [string, string] => x.length === 2 && !!x[0] && !!x[1])
        .map(([platform, puuid]) => ({ platform, puuid })),
      huntPlayers: e.META_HUNT_PLAYERS,
    },
    metaSync: { enabled: e.META_IMPORT, baseUrl: e.META_SYNC_URL.replace(/\/+$/, '') },
    llmBaseUrl: e.LLM_BASE_URL,
    llmApiKey: e.LLM_API_KEY,
    llmModel: e.LLM_MODEL,
    llmPrice:
      e.LLM_PRICE_INPUT_PER_M !== undefined && e.LLM_PRICE_OUTPUT_PER_M !== undefined
        ? { input: e.LLM_PRICE_INPUT_PER_M, output: e.LLM_PRICE_OUTPUT_PER_M }
        : undefined,
  };
}
