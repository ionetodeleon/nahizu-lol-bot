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
  LOL_LOCKFILE_PATH: z.string().default('C:\\Riot Games\\League of Legends\\lockfile'),
  DDRAGON_LOCALE: z.string().default('es_MX'),
  RIOT_API_KEY: z.preprocess(emptyToUndefined, z.string().optional()),
  RIOT_PLATFORM: z.string().default('la2'),
  RIOT_REGION: z.string().default('americas'),
  ANTHROPIC_API_KEY: z.preprocess(emptyToUndefined, z.string().optional()),
  ANTHROPIC_MODEL: z.string().default('claude-sonnet-5-5'),
});

export interface Config {
  port: number;
  host: string;
  logLevel: z.infer<typeof EnvSchema>['LOG_LEVEL'];
  dataDir: string;
  webOrigin: string;
  mock: boolean;
  lockfilePath: string;
  ddragonLocale: string;
  riotApiKey: string | undefined;
  riotPlatform: string;
  riotRegion: string;
  anthropicApiKey: string | undefined;
  anthropicModel: string;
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
    dataDir: path.resolve(e.DATA_DIR),
    webOrigin: e.WEB_ORIGIN,
    mock: e.MOCK,
    lockfilePath: e.LOL_LOCKFILE_PATH,
    ddragonLocale: e.DDRAGON_LOCALE,
    riotApiKey: e.RIOT_API_KEY,
    riotPlatform: e.RIOT_PLATFORM,
    riotRegion: e.RIOT_REGION,
    anthropicApiKey: e.ANTHROPIC_API_KEY,
    anthropicModel: e.ANTHROPIC_MODEL,
  };
}
