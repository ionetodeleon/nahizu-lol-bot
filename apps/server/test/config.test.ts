import { describe, expect, it } from 'vitest';
import { loadConfig } from '../src/config';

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

  it('falla con mensaje claro ante valores inválidos', () => {
    expect(() => loadConfig({ PORT: 'abc' })).toThrow(/Configuración inválida.*PORT/);
  });
});
