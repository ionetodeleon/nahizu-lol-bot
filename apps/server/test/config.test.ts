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

  it('falla con mensaje claro ante valores inválidos', () => {
    expect(() => loadConfig({ PORT: 'abc' })).toThrow(/Configuración inválida.*PORT/);
  });
});
