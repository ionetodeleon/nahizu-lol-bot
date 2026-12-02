import fs from 'node:fs';
import path from 'node:path';
import { z } from 'zod';

const boolish = z
  .enum(['0', '1', 'true', 'false', ''])
  .default('0')
  .transform((v) => v === '1' || v === 'true');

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
  FIXTURES_DIR: z.string().default('fixtures'),
  LIVE_CLIENT_PORT: z.coerce.number().int().default(2999),
  LOL_LOCKFILE_PATH: z.string().default('C:\\Riot Games\\League of Legends\\lockfile'),
  DDRAGON_LOCALE: z.string().default('es_MX'),
  RIOT_API_KEY: z.preprocess(emptyToUndefined, z.string().optional()),
  RIOT_PLATFORM: z.string().default('la2'),
  RIOT_REGION: z.string().default('americas'),
  LLM_BASE_URL: z.string().url().default('https://api.groq.com/openai/v1'),
  LLM_API_KEY: z.preprocess(emptyToUndefined, z.string().optional()),
  LLM_MODEL: z.string().default('openai/gpt-oss-120b'),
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
  fixturesDir: string;
  liveClientPort: number;
  lockfilePath: string;
  ddragonLocale: string;
  riotApiKey: string | undefined;
  riotPlatform: string;
  riotRegion: string;
  /** Endpoint OpenAI-compatible (Groq por defecto). */
  llmBaseUrl: string;
  /** Sin key la app funciona solo con la heurística. */
  llmApiKey: string | undefined;
  llmModel: string;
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
    mock: e.MOCK,
    mockScenario: e.MOCK_SCENARIO,
    mockSpeed: e.MOCK_SPEED,
    mockLoop: e.MOCK_LOOP,
    fixturesDir: path.resolve(findRepoRoot(), e.FIXTURES_DIR),
    liveClientPort: e.LIVE_CLIENT_PORT,
    lockfilePath: e.LOL_LOCKFILE_PATH,
    ddragonLocale: e.DDRAGON_LOCALE,
    riotApiKey: e.RIOT_API_KEY,
    riotPlatform: e.RIOT_PLATFORM,
    riotRegion: e.RIOT_REGION,
    llmBaseUrl: e.LLM_BASE_URL,
    llmApiKey: e.LLM_API_KEY,
    llmModel: e.LLM_MODEL,
  };
}
