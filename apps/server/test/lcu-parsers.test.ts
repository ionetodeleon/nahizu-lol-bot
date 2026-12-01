import { describe, expect, it } from 'vitest';
import { parseSummoner } from '../src/lcu/api';
import { parseChampSelectSession } from '../src/lcu/champ-select';
import {
  LcuCredentialsError,
  parseLockfile,
  parseProcessArgs,
  readProcessCredentials,
  resolveCredentials,
} from '../src/lcu/credentials';
import { toGameflowPhase } from '../src/lcu/gameflow';
import { parseWampMessage } from '../src/lcu/ws';

describe('parseLockfile', () => {
  it('parsea name:pid:port:password:protocol', () => {
    expect(parseLockfile('LeagueClient:12345:51234:abcDEF_123-x:https\n')).toEqual({
      port: 51234,
      password: 'abcDEF_123-x',
      protocol: 'https',
      source: 'lockfile',
      pid: 12345,
    });
  });

  it.each([
    ['', /5 campos/],
    ['a:b:c', /5 campos/],
    ['LeagueClient:1:abc:pw:https', /puerto/],
    ['LeagueClient:1:99999:pw:https', /puerto/],
    ['LeagueClient:1:5000::https', /contraseña/],
  ])('rechaza %j', (content, msg) => {
    expect(() => parseLockfile(content)).toThrow(LcuCredentialsError);
    expect(() => parseLockfile(content)).toThrow(msg);
  });
});

describe('credenciales desde el proceso', () => {
  const cmd =
    '"C:/Riot Games/League of Legends/LeagueClientUx.exe" "--riotclient-auth-token=zzz" "--riotclient-app-port=50000" ' +
    '"--app-port=52345" "--remoting-auth-token=tok_EN-123" "--install-directory=C:\\Riot Games\\League of Legends"';

  it('extrae --app-port y --remoting-auth-token', () => {
    expect(parseProcessArgs(cmd)).toMatchObject({
      port: 52345,
      password: 'tok_EN-123',
      source: 'process',
    });
  });

  it('no confunde con los args de riotclient', () => {
    expect(
      parseProcessArgs('"--riotclient-app-port=50000" "--riotclient-auth-token=zzz"'),
    ).toBeUndefined();
  });

  it('en Windows ejecuta PowerShell sin shell y parsea la salida', async () => {
    let call: [string, string[]] | undefined;
    const creds = await readProcessCredentials(async (file, args) => {
      call = [file, args];
      return cmd;
    }, 'win32');
    expect(creds?.port).toBe(52345);
    expect(call?.[0]).toBe('powershell.exe');
    expect(call?.[1].join(' ')).toContain('LeagueClientUx.exe');
  });

  it('en otros SO no intenta PowerShell', async () => {
    let called = false;
    const creds = await readProcessCredentials(async () => ((called = true), cmd), 'linux');
    expect(creds).toBeUndefined();
    expect(called).toBe(false);
  });

  it('si PowerShell falla devuelve undefined', async () => {
    const creds = await readProcessCredentials(async () => {
      throw new Error('boom');
    }, 'win32');
    expect(creds).toBeUndefined();
  });

  it('resolveCredentials: sin lockfile cae al proceso', async () => {
    const creds = await resolveCredentials({
      lockfilePath: '/no/existe/lockfile',
      platform: 'win32',
      run: async () => cmd,
    });
    expect(creds?.source).toBe('process');
  });
});

describe('parseWampMessage', () => {
  it('parsea eventos OnJsonApiEvent', () => {
    const raw = JSON.stringify([
      8,
      'OnJsonApiEvent',
      { uri: '/x', eventType: 'Create', data: { a: 1 } },
    ]);
    expect(parseWampMessage(raw)).toEqual({ uri: '/x', eventType: 'Create', data: { a: 1 } });
  });
  it('ignora basura y otros mensajes', () => {
    expect(parseWampMessage('no json')).toBeUndefined();
    expect(parseWampMessage('[8,"Otro",{}]')).toBeUndefined();
    expect(parseWampMessage('[5,"OnJsonApiEvent"]')).toBeUndefined();
    expect(parseWampMessage('[8,"OnJsonApiEvent",{"data":1}]')).toBeUndefined();
  });
});

describe('gameflow y summoner', () => {
  it('fases desconocidas caen en Unknown', () => {
    expect(toGameflowPhase('ChampSelect')).toBe('ChampSelect');
    expect(toGameflowPhase('FaseNueva')).toBe('Unknown');
    expect(toGameflowPhase(null)).toBe('Unknown');
  });
  it('parseSummoner usa displayName si no hay gameName', () => {
    expect(
      parseSummoner({ summonerId: 1, puuid: 'p', displayName: 'Viejo', summonerLevel: 5 }),
    ).toMatchObject({ gameName: 'Viejo', tagLine: '' });
    expect(parseSummoner({ nada: true })).toBeNull();
  });
});

describe('parseChampSelectSession', () => {
  const session = (over: Record<string, unknown> = {}) => ({
    localPlayerCellId: 2,
    timer: { phase: 'BAN_PICK' },
    myTeam: [
      { cellId: 0, championId: 0, championPickIntent: 0, assignedPosition: 'TOP', summonerId: 1 },
      {
        cellId: 2,
        championId: 0,
        championPickIntent: 777,
        assignedPosition: 'MIDDLE',
        summonerId: 2,
      },
    ],
    theirTeam: [
      { cellId: 5, championId: 0, championPickIntent: 0, assignedPosition: 'TOP' },
      { cellId: 7, championId: 103, championPickIntent: 0, assignedPosition: 'MIDDLE' },
    ],
    actions: [
      [{ actorCellId: 2, championId: 777, completed: false, type: 'pick' }],
      [{ actorCellId: 7, championId: 103, completed: true, type: 'pick' }],
    ],
    bans: { myTeamBans: [11, 0], theirTeamBans: [64] },
    ...over,
  });

  it('hover: usa la intención y marca no bloqueado', () => {
    const s = parseChampSelectSession(session());
    expect(s).toMatchObject({
      phase: 'BAN_PICK',
      myChampionId: 777,
      myChampionLocked: false,
      myPosition: 'middle',
      laneOpponentChampionId: 103,
      bans: [11, 64],
    });
  });

  it('bloqueo: la acción de pick completada marca locked', () => {
    const raw = session({
      myTeam: [{ cellId: 2, championId: 777, championPickIntent: 777, assignedPosition: 'MIDDLE' }],
      actions: [[{ actorCellId: 2, championId: 777, completed: true, type: 'pick' }]],
    });
    const s = parseChampSelectSession(raw);
    expect(s?.myChampionLocked).toBe(true);
    expect(s?.myChampionId).toBe(777);
  });

  it('sin rival visible en la línea → null', () => {
    const s = parseChampSelectSession(
      session({ theirTeam: [{ cellId: 7, championId: 0, assignedPosition: 'MIDDLE' }] }),
    );
    expect(s?.laneOpponentChampionId).toBeNull();
  });

  it('ARAM (sin acciones) con campeón asignado cuenta como bloqueado', () => {
    const s = parseChampSelectSession({
      localPlayerCellId: 0,
      myTeam: [{ cellId: 0, championId: 99 }],
      theirTeam: [],
      actions: [],
    });
    expect(s).toMatchObject({
      myChampionId: 99,
      myChampionLocked: true,
      laneOpponentChampionId: null,
    });
  });

  it('no expone nombres de invocador (ni summonerId)', () => {
    const s = parseChampSelectSession(session());
    expect(JSON.stringify(s)).not.toMatch(/summoner|name/i);
  });

  it('entrada inválida → undefined', () => {
    expect(parseChampSelectSession({ foo: 1 })).toBeUndefined();
    expect(parseChampSelectSession(null)).toBeUndefined();
  });
});
