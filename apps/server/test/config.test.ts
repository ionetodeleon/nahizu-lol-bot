import { describe, expect, it } from 'vitest';
import path from 'node:path';
import { findRepoRoot, loadConfig } from '../src/config';

describe('loadConfig', () => {
  it('aplica defaults y trata keys vacías como ausentes', () => {
    const c = loadConfig({ RIOT_API_KEY: '', LLM_API_KEY: '  ' });
    expect(c).toMatchObject({
      port: 4000,
      mock: false,
      riotPlatform: 'la2',
      riotRegion: 'americas',
      ddragonLocale: 'es_MX',
    });
    expect(c.riotApiKey).toBeUndefined();
    expect(c.llmApiKey).toBeUndefined();
    expect(c.llmBaseUrl).toBe('https://api.groq.com/openai/v1');
    expect(c.llmModel).toBe('openai/gpt-oss-120b');
  });

  it('parsea MOCK y PORT', () => {
    expect(loadConfig({ MOCK: '1', PORT: '5001' })).toMatchObject({ mock: true, port: 5001 });
  });

  it('permite cambiar el proveedor OpenAI-compatible por env', () => {
    const c = loadConfig({
      LLM_BASE_URL: 'http://localhost:11434/v1',
      LLM_API_KEY: 'k',
      LLM_MODEL: 'llama3',
    });
    expect(c).toMatchObject({
      llmBaseUrl: 'http://localhost:11434/v1',
      llmApiKey: 'k',
      llmModel: 'llama3',
    });
  });

  it('rechaza una LLM_BASE_URL que no es URL', () => {
    expect(() => loadConfig({ LLM_BASE_URL: 'groq' })).toThrow(/LLM_BASE_URL/);
  });

  it('DATA_DIR relativo se ancla a la raíz del monorepo, sin importar el cwd', () => {
    const root = findRepoRoot();
    expect(path.basename(root)).not.toBe('server');
    expect(loadConfig({}).dataDir).toBe(path.join(root, 'data'));
    // Desde apps/server (como corre `pnpm --filter`) debe dar la misma raíz:
    expect(findRepoRoot(path.join(root, 'apps', 'server'))).toBe(root);
    expect(loadConfig({ DATA_DIR: path.join(root, 'otra') }).dataDir).toBe(path.join(root, 'otra'));
  });

  it('META_*: listas separadas por comas, defaults (la2, las 3 ligas, muestra 30) y validación', () => {
    const d = loadConfig({}).meta;
    expect(d).toEqual({
      platforms: ['la2'],
      tiers: ['challenger', 'grandmaster', 'master'],
      champions: [],
      minSample: 30,
      matchesPerPlayer: 20,
      maxAgeDays: 14,
      standardMinTier: 'EMERALD',
      standardPlatforms: ['la2', 'na1', 'euw1', 'kr'],
      highEloPlatforms: ['la2', 'na1', 'kr'],
      highEloShare: 0.25,
      modeShares: { aram: 0.2, mayhem: 0.08, urf: 0.05, arena: 0.08 },
      activeQueues: [2400, 1740],
      extraSeeds: [],
      huntPlayers: 300,
    });
    const c = loadConfig({
      META_PLATFORMS: 'la2, kr ,na1',
      META_TIERS: 'challenger',
      META_CHAMPIONS: 'Yone, Wukong',
      META_MIN_SAMPLE: '50',
    }).meta;
    expect(c).toMatchObject({
      platforms: ['la2', 'kr', 'na1'],
      tiers: ['challenger'],
      champions: ['Yone', 'Wukong'],
      minSample: 50,
    });
    expect(
      loadConfig({ META_STANDARD_MIN_TIER: 'DIAMOND', META_HIGH_ELO_SHARE: '0.5' }).meta,
    ).toMatchObject({ standardMinTier: 'DIAMOND', highEloShare: 0.5 });
    expect(
      loadConfig({ META_ACTIVE_QUEUES: '2400, 1700', META_EXTRA_SEEDS: 'la2:abc, mal' }).meta,
    ).toMatchObject({
      activeQueues: [2400, 1700],
      extraSeeds: [{ platform: 'la2', puuid: 'abc' }],
    });
    expect(
      loadConfig({ META_MODE_SHARE: 'aram=0.5, urf=0.1, swarm=0.3, mayhem=x' }).meta.modeShares,
    ).toEqual({
      aram: 0.5,
      urf: 0.1,
    }); // modos desconocidos o valores inválidos se ignoran
    expect(loadConfig({ META_MODE_SHARE: '0' }).meta.modeShares).toEqual({});
    expect(() => loadConfig({ META_STANDARD_MIN_TIER: 'EMERALDA' })).toThrow(
      /META_STANDARD_MIN_TIER/,
    );
    expect(() => loadConfig({ META_PLATFORMS: 'la2,mordor' })).toThrow(/META_PLATFORMS/);
    expect(() => loadConfig({ META_TIERS: 'bronze' })).toThrow(/META_TIERS/);
    expect(() => loadConfig({ META_MIN_SAMPLE: '0' })).toThrow(/META_MIN_SAMPLE/);
    expect(() => loadConfig({ RIOT_PLATFORM: 'zzz' })).toThrow(/RIOT_PLATFORM/);
  });

  it('RIOT_LIMITS: por defecto los de la key personal; con una Production Key se cambia solo la variable', () => {
    expect(loadConfig({}).riotLimits).toEqual({
      perShortWindow: 18,
      perLongWindow: 95,
      shortWindowMs: 1000,
      longWindowMs: 120_000,
    });
    expect(loadConfig({ RIOT_LIMITS: '450/10, 27000/600' }).riotLimits).toEqual({
      perShortWindow: 450,
      perLongWindow: 27000,
      shortWindowMs: 10_000,
      longWindowMs: 600_000,
    });
    expect(loadConfig({ RIOT_LIMITS: 'basura' }).riotLimits.perShortWindow).toBe(18);
  });

  it('falla con mensaje claro ante valores inválidos', () => {
    expect(() => loadConfig({ PORT: 'abc' })).toThrow(/Configuración inválida.*PORT/);
  });
});
