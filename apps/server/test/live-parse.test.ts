import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { loadConfig } from '../src/config';
import { internalChampionName, normalizePosition, parseAllGameData } from '../src/liveclient/parse';

const fixture = JSON.parse(
  fs.readFileSync(path.join(loadConfig({}).fixturesDir, 'livegame', 'yone-mid-vs-ap.json'), 'utf8'),
) as { frames: Array<{ allgamedata: unknown }> };
const frame = (i: number) => fixture.frames[i]!.allgamedata;

describe('parseAllGameData', () => {
  it('normaliza una partida completa (10 jugadores, activo, oro, runas, eventos)', () => {
    const s = parseAllGameData(frame(5))!;
    expect(s).toBeDefined();
    expect(s.players).toHaveLength(10);
    expect(s.mapNumber).toBe(11);
    expect(s.gameMode).toBe('CLASSIC');
    expect(s.activePlayer).toMatchObject({ name: 'Mock#LAS', level: 5, currentGold: 650 });
    expect(s.activePlayer.runeIds).toEqual(expect.arrayContaining([8010, 5005]));
    expect(s.activePlayer.stats.maxHealth).toBeGreaterThan(0);
    expect(s.events.map((e) => e.name)).toEqual(['GameStart', 'MinionsSpawning']);
  });

  it('marca al jugador activo y normaliza posición a minúsculas', () => {
    const s = parseAllGameData(frame(0))!;
    const active = s.players.filter((p) => p.isActive);
    expect(active).toHaveLength(1);
    expect(active[0]).toMatchObject({ championName: 'Yone', position: 'middle', team: 'ORDER' });
  });

  it('posición «NONE» o vacía no es un rol: queda vacía', () => {
    expect(normalizePosition('NONE')).toBe('');
    expect(normalizePosition('')).toBe('');
    expect(normalizePosition('UTILITY')).toBe('utility');
    expect(normalizePosition('Middle')).toBe('middle');
  });

  it('resuelve championId desde el nombre interno (MonkeyKing ≠ Wukong)', () => {
    const resolver = (internal: string, display: string) =>
      ({ Yone: 777, MonkeyKing: 62 })[internal] ?? (display === 'Syndra' ? 134 : null);
    const s = parseAllGameData(frame(0), resolver)!;
    expect(s.players.find((p) => p.championName === 'Yone')?.championId).toBe(777);
    expect(s.players.find((p) => p.championName === 'Syndra')?.championId).toBe(134);
    expect(s.players.find((p) => p.championName === 'Karma')?.championId).toBeNull();
    expect(internalChampionName('game_character_displayname_MonkeyKing', 'Wukong')).toBe(
      'MonkeyKing',
    );
    expect(internalChampionName('', 'Wukong')).toBe('Wukong');
  });

  it('pantalla de carga / datos incompletos → undefined ("cargando", no error)', () => {
    expect(parseAllGameData({ error: 'Invalid URL' })).toBeUndefined();
    expect(parseAllGameData({})).toBeUndefined();
    expect(parseAllGameData(null)).toBeUndefined();
    const f = JSON.parse(JSON.stringify(frame(0)));
    f.activePlayer = {};
    expect(parseAllGameData(f)).toBeUndefined();
    const g = JSON.parse(JSON.stringify(frame(0)));
    g.allPlayers = [];
    expect(parseAllGameData(g)).toBeUndefined();
  });

  it('si el activo no figura entre los jugadores → undefined', () => {
    const f = JSON.parse(JSON.stringify(frame(0)));
    f.activePlayer.riotId = 'Otro#X';
    f.activePlayer.summonerName = 'Otro';
    expect(parseAllGameData(f)).toBeUndefined();
  });

  it('tolera campos faltantes (bots sin riotId, sin escudos de runas)', () => {
    const f = JSON.parse(JSON.stringify(frame(0)));
    f.allPlayers[0].riotId = '';
    delete f.allPlayers[0].scores;
    delete f.activePlayer.fullRunes;
    const s = parseAllGameData(f)!;
    expect(s.players[0]!.name).toBe(f.allPlayers[0].summonerName);
    expect(s.players[0]!.kills).toBe(0);
    expect(s.activePlayer.runeIds).toEqual([]);
  });
});
