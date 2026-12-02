import type { Platform } from '@lolcoach/shared';
import type { Db } from '../db';
import type { StateStore } from '../state';
import { SqliteCache } from './cache';
import { RiotClient, type RiotClientOptions } from './client';
import { RiotApi } from './endpoints';

export interface RiotRuntime {
  client: RiotClient;
  api: RiotApi;
  /** Termina cuando se verificó la key (no hace falta esperarla: el server arranca igual). */
  verified: Promise<void>;
}

/**
 * Crea el cliente de Riot si hay key y verifica que funcione (el indicador pasa de "key lista" a conectado/desconectado).
 * Sin key devuelve `undefined`: la app sigue sin meta ni scouting.
 */
export async function setupRiot(opts: {
  apiKey: string | undefined;
  platform: Platform;
  limits?: RiotClientOptions['limits'];
  db: Db;
  state: StateStore;
  log: RiotClientOptions['log'];
  overrides?: Partial<RiotClientOptions>;
}): Promise<RiotRuntime | undefined> {
  const { apiKey, platform, db, state, log } = opts;
  if (!apiKey) {
    state.setConnection('riotApi', 'disabled');
    return undefined;
  }
  const client = new RiotClient({
    apiKey,
    ...(opts.limits ? { limits: opts.limits } : {}),
    ...(log ? { log } : {}),
    cache: new SqliteCache(db),
    onStatus: (s) => state.setConnection('riotApi', s),
    ...opts.overrides,
  });
  const api = new RiotApi(client);
  state.setConnection('riotApi', 'connecting');
  // La verificación va en segundo plano: sin red no debe demorar el arranque.
  const verified = api.platformStatus(platform).then(
    () => undefined,
    (err: unknown) => {
      // 401/403 ya dejó el estado en "disconnected"; un error de red lo deja en "connecting" hasta el próximo pedido.
      log?.warn({ err: String(err) }, 'Riot API: no se pudo verificar la key');
    },
  );
  return { client, api, verified };
}
