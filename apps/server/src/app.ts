import path from 'node:path';
import cors from '@fastify/cors';
import websocket from '@fastify/websocket';
import { ClientCommand } from '@lolcoach/shared';
import Fastify, { type FastifyBaseLogger, type FastifyInstance } from 'fastify';
import type { Logger } from 'pino';
import type { Config } from './config';
import type { DdragonService } from './ddragon/service';
import type { Hub } from './hub';
import { SettingsStore, SettingsValidationError } from './settings/store';
import { StateStore } from './state';

export interface AppDeps {
  config: Config;
  log: Logger;
  ddragon: DdragonService;
  state?: StateStore;
  settings?: SettingsStore;
}

export async function buildApp(
  deps: AppDeps,
): Promise<{ app: FastifyInstance; hub: Hub; state: StateStore; settings: SettingsStore }> {
  const { config, log, ddragon } = deps;
  const app: FastifyInstance = Fastify({ loggerInstance: log as FastifyBaseLogger });
  const state = deps.state ?? new StateStore(config);
  const hub = state.hub;
  const settings =
    deps.settings ??
    new SettingsStore(path.join(config.dataDir, 'settings.json'), config.riotPlatform, (m) =>
      log.warn(m),
    );
  state.setSettings(settings.get());
  settings.onChange((s) => state.setSettings(s));

  await app.register(cors, {
    origin: [config.webOrigin],
    methods: ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE'],
  });
  await app.register(websocket);

  app.get('/api/health', async () => ({
    ok: true,
    mock: config.mock,
    connections: state.connections,
    ddragon: ddragon.status(),
  }));

  app.get('/api/state', async () => state.toJSON());

  app.get('/api/settings', async () => settings.get());

  app.put('/api/settings', async (req, reply) => {
    try {
      return settings.update(req.body);
    } catch (err) {
      if (err instanceof SettingsValidationError)
        return reply.code(400).send({ error: 'settings inválidos', issues: err.issues });
      throw err;
    }
  });

  app.get('/api/ddragon/status', async () => ddragon.status());

  app.get<{ Params: { locale: string }; Querystring: { kind?: string } }>(
    '/api/ddragon/:locale/items',
    async (req, reply) => {
      const data = ddragon.get(req.params.locale);
      if (!data) return reply.code(404).send({ error: 'locale no disponible' });
      const kind = req.query.kind;
      return kind ? data.items.filter((i) => i.kind === kind) : data.items;
    },
  );

  for (const resource of ['champions', 'runes', 'spells'] as const) {
    app.get<{ Params: { locale: string } }>(
      `/api/ddragon/:locale/${resource}`,
      async (req, reply) => {
        const data = ddragon.get(req.params.locale);
        if (!data) return reply.code(404).send({ error: 'locale no disponible' });
        return data[resource];
      },
    );
  }

  app.get('/ws', { websocket: true }, (socket) => {
    socket.send(
      JSON.stringify({
        type: 'hello',
        mock: config.mock,
        ddragonVersion: ddragon.status().version,
      }),
    );
    hub.add(socket); // reenvía el último estado (conexiones, fase, invocador, champ select)
    socket.on('message', (raw) => {
      let json: unknown;
      try {
        json = JSON.parse(raw.toString());
      } catch {
        return;
      }
      const cmd = ClientCommand.safeParse(json);
      if (!cmd.success) return log.warn({ issues: cmd.error.issues }, 'comando WS inválido');
      log.debug({ cmd: cmd.data }, 'comando WS (manejado en fases posteriores)');
    });
  });

  return { app, hub, state, settings };
}
