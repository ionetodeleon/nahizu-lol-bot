import { describe, expect, it } from 'vitest';
import {
  DuoState,
  idHash,
  packSignal,
  parseDuoMessage,
  sameGame,
  unpackSignal,
  verifyCode,
  type DuoState as S,
} from '../src';

const state = (over: Partial<S> = {}): S => ({
  inGame: true,
  champion: 'Yone',
  role: 'middle',
  level: 9,
  nextItem: 'Fauces de Malmortius',
  window: 'trade',
  runes: ['Ritmo Letal', 'Brujería'],
  me: 'aaaaaaaaaaaaaaaa',
  players: ['aaaaaaaaaaaaaaaa', 'bbbbbbbbbbbbbbbb'],
  ...over,
});

describe('modo dúo: protocolo', () => {
  it('acepta hello, state y bye; rechaza todo lo demás (texto roto, tipos desconocidos, campos de más)', () => {
    expect(parseDuoMessage(JSON.stringify({ t: 'hello', v: 1, name: 'Fran' }))).toEqual({
      t: 'hello',
      v: 1,
      name: 'Fran',
    });
    expect(parseDuoMessage(JSON.stringify({ t: 'state', state: state() }))).toMatchObject({
      t: 'state',
    });
    expect(parseDuoMessage(JSON.stringify({ t: 'bye' }))).toEqual({ t: 'bye' });
    expect(parseDuoMessage('no es json')).toBeNull();
    expect(parseDuoMessage(JSON.stringify({ t: 'comando', x: 1 }))).toBeNull();
    expect(parseDuoMessage(JSON.stringify({ t: 'hello', v: 2 }))).toBeNull(); // versión distinta
    expect(parseDuoMessage(new ArrayBuffer(8))).toBeNull();
    expect(parseDuoMessage('x'.repeat(5000))).toBeNull(); // demasiado grande
  });

  it('el estado es ESTRICTO: nunca pasa una key ni datos crudos de más', () => {
    expect(DuoState.safeParse(state()).success).toBe(true);
    expect(DuoState.safeParse({ ...state(), riotApiKey: 'RGAPI-xxxx' }).success).toBe(false);
    expect(DuoState.safeParse({ ...state(), puuid: 'abc' }).success).toBe(false);
    expect(
      parseDuoMessage(JSON.stringify({ t: 'state', state: { ...state(), llmApiKey: 'gsk_x' } })),
    ).toBeNull();
  });

  it('límites: nivel 1–18, ventana válida, hashes de 16 caracteres, máximo 10 jugadores', () => {
    expect(DuoState.safeParse(state({ level: 19 })).success).toBe(false);
    expect(DuoState.safeParse(state({ window: 'otra' as never })).success).toBe(false);
    expect(DuoState.safeParse(state({ me: 'corto' })).success).toBe(false);
    expect(DuoState.safeParse(state({ players: Array(11).fill('cccccccccccccccc') })).success).toBe(
      false,
    );
    expect(
      DuoState.safeParse(
        state({
          champion: null,
          role: null,
          level: null,
          nextItem: null,
          window: null,
          runes: [],
          me: null,
          players: [],
          inGame: false,
        }),
      ).success,
    ).toBe(true);
  });

  it('hash del Riot ID: estable, sin importar mayúsculas ni espacios, y distinto entre jugadores', async () => {
    expect(await idHash('Fran#LAS')).toBe(await idHash('  fran#las '));
    expect(await idHash('Fran#LAS')).not.toBe(await idHash('Otro#LAS'));
    expect(await idHash('Fran#LAS')).toHaveLength(16);
  });

  it('«misma partida»: los dos tienen que figurar en la lista del otro y estar en partida', () => {
    const a = state({ me: 'aaaaaaaaaaaaaaaa', players: ['aaaaaaaaaaaaaaaa', 'bbbbbbbbbbbbbbbb'] });
    const b = state({ me: 'bbbbbbbbbbbbbbbb', players: ['aaaaaaaaaaaaaaaa', 'bbbbbbbbbbbbbbbb'] });
    expect(sameGame(a, b)).toBe(true);
    expect(sameGame(a, { ...b, players: ['cccccccccccccccc'] })).toBe(false);
    expect(sameGame(a, { ...b, inGame: false })).toBe(false);
    expect(sameGame({ ...a, me: null }, b)).toBe(false);
  });

  it('señalización: empaquetar y desempaquetar una oferta; texto cortado o ajeno → null', async () => {
    const sdp =
      'v=0\r\no=- 123 2 IN IP4 127.0.0.1\r\ns=-\r\n' +
      'a=candidate:1 1 udp 2113937151 192.168.1.20 54321 typ host\r\n'.repeat(20);
    const text = await packSignal({ t: 'offer', sdp });
    expect(text.startsWith('NHZ1.')).toBe(true);
    expect(text.length).toBeLessThan(sdp.length); // comprimido
    expect(await unpackSignal(text)).toEqual({ t: 'offer', sdp });
    expect(await unpackSignal(`  ${text}\n`)).toEqual({ t: 'offer', sdp });
    expect(await unpackSignal(text.slice(0, -10))).toBeNull(); // cortado al copiar
    expect(await unpackSignal('hola')).toBeNull();
    expect(await unpackSignal('NHZ1.@@@')).toBeNull();
  });

  it('código de verificación: 6 caracteres, igual para la misma oferta y distinto para otra', async () => {
    const c = await verifyCode('v=0 oferta uno');
    expect(c).toMatch(/^[A-HJ-NP-Z2-9]{6}$/);
    expect(await verifyCode('v=0 oferta uno')).toBe(c);
    expect(await verifyCode('v=0 oferta dos')).not.toBe(c);
  });
});
