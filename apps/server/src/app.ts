import cors from '@fastify/cors';
import websocket from '@fastify/websocket';
import { ClientCommand, type ConnectionStatus } from '@lolcoach/shared';
import Fastify, { type FastifyBaseLogger, type FastifyInstance } from 'fastify';
import type { Logger } from 'pino';
import type { Config } from './config';
import type { DdragonService } from './ddragon/service';
import { Hub } from './hub';

export interface AppDeps {
  config: Config;
  log: Logger;
  ddragon: DdragonService;
}

export function connectionStatus(config: Config): ConnectionStatus {
  return {
    lcu: config.mock ? 'disabled' : 'disconnected',
    liveApi: config.mock ? 'disabled' : 'disconnected',
    riotApi: config.riotApiKey ? 'connecting' : 'disabled',
    llm: config.anthropicApiKey ? 'connecting' : 'disabled',
  };
}

export async function buildApp(deps: AppDeps): Promise<{ app: FastifyInstance; hub: Hub }> {
  const { config, log, ddragon } = deps;
  const app: FastifyInstance = Fastify({ loggerInstance: log as FastifyBaseLogger });
  const hub = new Hub();

  await app.register(cors, { origin: [config.webOrigin] });
  await app.register(websocket);

  app.get('/api/health', async () => ({
    ok: true,
    mock: config.mock,
    connections: connectionStatus(config),
    ddragon: ddragon.status(),
  }));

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
    hub.add(socket);
    socket.send(
      JSON.stringify({
        type: 'hello',
        mock: config.mock,
        ddragonVersion: ddragon.status().version,
      }),
    );
    socket.send(JSON.stringify({ type: 'connections', status: connectionStatus(config) }));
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

  return { app, hub };
}
