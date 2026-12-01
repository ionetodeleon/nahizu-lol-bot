import { describe, expect, it } from 'vitest';
import { loadConfig } from '../src/config';

describe('loadConfig', () => {
  it('aplica defaults y trata keys vacías como ausentes', () => {
    const c = loadConfig({ RIOT_API_KEY: '', ANTHROPIC_API_KEY: '  ' });
    expect(c).toMatchObject({
      port: 4000,
      mock: false,
      riotPlatform: 'la2',
      riotRegion: 'americas',
      ddragonLocale: 'es_MX',
    });
    expect(c.riotApiKey).toBeUndefined();
    expect(c.anthropicApiKey).toBeUndefined();
  });

  it('parsea MOCK y PORT', () => {
    expect(loadConfig({ MOCK: '1', PORT: '5001' })).toMatchObject({ mock: true, port: 5001 });
  });

  it('falla con mensaje claro ante valores inválidos', () => {
    expect(() => loadConfig({ PORT: 'abc' })).toThrow(/Configuración inválida.*PORT/);
  });
});
