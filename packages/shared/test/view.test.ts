import { describe, expect, it } from 'vitest';
import { deriveViewState } from '../src/view';

describe('deriveViewState', () => {
  it('cliente no conectado → client_closed sin importar la fase', () => {
    expect(deriveViewState('disconnected', 'InProgress')).toBe('client_closed');
    expect(deriveViewState('connecting', 'None')).toBe('client_closed');
    expect(deriveViewState(undefined, 'Lobby')).toBe('client_closed');
  });

  it.each([
    ['None', 'lobby'],
    ['Lobby', 'lobby'],
    ['Matchmaking', 'lobby'],
    ['ReadyCheck', 'lobby'],
    ['ChampSelect', 'champ_select'],
    ['GameStart', 'loading'],
    ['InProgress', 'in_game'],
    ['Reconnect', 'in_game'],
    ['WaitingForStats', 'post_game'],
    ['PreEndOfGame', 'post_game'],
    ['EndOfGame', 'post_game'],
    ['Unknown', 'lobby'],
  ] as const)('conectado + %s → %s', (phase, view) => {
    expect(deriveViewState('connected', phase)).toBe(view);
  });
});
