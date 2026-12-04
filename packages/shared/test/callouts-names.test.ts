import { describe, expect, it } from 'vitest';
import { spellFromName } from '../src/callouts';

describe('hechizos por el nombre que muestra la partida', () => {
  it('reconoce los nombres en español y los ids', () => {
    expect(spellFromName('Destello')).toBe('flash');
    expect(spellFromName('Teletransporte')).toBe('teleport');
    expect(spellFromName('Prender')).toBe('ignite');
    expect(spellFromName('Aplastar')).toBe('smite');
    expect(spellFromName('Castigo')).toBe('smite');
    expect(spellFromName('Extenuar')).toBe('exhaust');
    expect(spellFromName('Extenuación')).toBe('exhaust');
    expect(spellFromName('SummonerFlash')).toBe('flash');
    expect(spellFromName('SummonerIgnite')).toBe('ignite');
    expect(spellFromName('SummonerDot')).toBe('ignite');
    expect(spellFromName('Fantasma')).toBe('ghost');
  });
  it('un nombre desconocido no inventa nada', () => {
    expect(spellFromName('Hechizo raro')).toBeNull();
    expect(spellFromName('')).toBeNull();
  });
});
