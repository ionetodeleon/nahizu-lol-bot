import path from 'node:path';
import cors from '@fastify/cors';
import type { ChampionAbilities } from './ddragon/abilities';
import websocket from '@fastify/websocket';
import { scrub } from './telemetry/scrub';
import type { Telemetry } from './telemetry/telemetry';
import { ClientCommand, GoalTypeSchema, augmentProfileForMode, toItemLite } from '@lolcoach/shared';
import { z } from 'zod';
import Fastify, { LogController, type FastifyBaseLogger, type FastifyInstance } from 'fastify';
import type { Logger } from 'pino';
import type { Config } from './config';
import type { DdragonService } from './ddragon/service';
import type { Hub } from './hub';
import type { MetaSync } from './meta/sync';
import { SecretsValidationError, type SecretsStore } from './settings/secrets';
import { SettingsStore, SettingsValidationError } from './settings/store';
import { StateStore } from './state';

import { registerSimRoutes } from './sim/routes';
import type { SimService } from './sim/service';
import type { JungleRoutes } from './jungle/service';
import type { AugmentService } from './augments/service';
import type { GoalsService } from './goals/service';
import { isLanRequest, type LanServer } from './lan/server';
import type { LanToken } from './lan/token';
import type { PatchService } from './patch/service';
import type { ChampionExplorer } from './explorer/service';
import type { PersonalService } from './personal/service';
import type { PostGameService } from './postgame/service';
import type { ProfileService } from './profile/service';
import type { LookupService } from './lookup/service';
import type { AccessStore } from './access/store';
import type { ProxyMonitor } from './access/monitor';
import type { AssistantReply } from './assistant/run';
import { spawn } from 'node:child_process';

export interface AppDeps {
  /** Pasiva y Q/W/E/R de cada campeón (íconos y descripciones). Sin esto el endpoint devuelve vacío. */
  abilities?: ChampionAbilities;
  config: Config;
  log: Logger;
  ddragon: DdragonService;
  state?: StateStore;
  settings?: SettingsStore;
  /** Keys guardadas localmente (pantalla de configuración). Sin esto, los endpoints de keys no existen. */
  secrets?: SecretsStore;
  /** Descarga de la meta compartida (estado y "buscar ahora"). */
  metaSync?: MetaSync;
  /** Cierre limpio (sale con código 0). Lo llama `/api/shutdown`. */
  onShutdown?: (() => void) | undefined;
  /** Reinicio supervisado (la app de escritorio vuelve a levantar el server). Por defecto: `process.exit(0)` solo si `NAHIZU_SUPERVISED=1`. */
  onRestart?: () => void;
  /** Acceso al proxy compartido (código de invitación). Sin esto los endpoints `/api/access` no existen. */
  access?: AccessStore;
  /** Verificador de conexiones en modo proxy (Diagnóstico). */
  monitor?: ProxyMonitor | undefined;
  /** Carpeta de logs (la fija la app de escritorio con `NAHIZU_LOG_DIR`). */
  logDir?: string | undefined;
  /** Modo de ventana del juego según el cliente de LoL (`null` = no se pudo leer). */
  windowMode?: () => Promise<'fullscreen' | 'windowed' | 'borderless' | null>;
  /** Métricas anónimas (opcional). */
  telemetry?: Telemetry;
  /** Últimas líneas del log (para los reportes de problema). */
  logTail?: () => string[];
  /** Perfil del jugador (pantalla de lobby). */
  profile?: ProfileService;
  lookup?: LookupService;
  /** Análisis de fin de partida e historial («Mis partidas»). */
  postgame?: PostGameService;
  /** Voz a texto (tecla para hablar): audio → texto. Sin IA configurada, no existe. */
  stt?: (audio: Buffer, mime: string) => Promise<string>;
  /** Asistente: pregunta → respuesta con los datos de la partida. */
  assistant?: (req: {
    question: string;
    timers: Array<{ champion: string; spell: string; endsAt: number }>;
  }) => Promise<AssistantReply>;
  /** Objetivos semanales. */
  goals?: GoalsService;
  /** Acceso desde la red local (el celular como segundo monitor). */
  lan?: { server: LanServer; token: LanToken };
  /** Rutas de apertura de jungla. */
  jungle?: JungleRoutes;
  augments?: AugmentService;
  /** Resumen del parche personalizado. */
  patchSummary?: PatchService;
  /** Explorador de campeones (tier list y detalle, sin internet). */
  explorer?: ChampionExplorer;
  /** Build personal («Mis estadísticas»). */
  personal?: PersonalService;
  /** Baja mis partidas nuevas ahora (botón «Actualizar mis partidas»). */
  collectMine?: (
    limit?: number,
  ) => Promise<{ added: number; already: number; skipped: number } | null>;
  /** Simulador (`SIM=1`): habilita `/api/dev/*`. */
  sim?: SimService;
  /** Comandos que llegan de la web por WS (p. ej. "Recalcular"). */
  onCommand?: (cmd: ClientCommand) => void;
}

export async function buildApp(
  deps: AppDeps,
): Promise<{ app: FastifyInstance; hub: Hub; state: StateStore; settings: SettingsStore }> {
  const { config, log, ddragon } = deps;
  const app: FastifyInstance = Fastify({
    loggerInstance: log as FastifyBaseLogger,
    // Un log por pedido es ruido en producción (la app de escritorio guarda el log); con LOG_LEVEL=debug vuelve.
    // (`disableRequestLogging` quedó deprecado en Fastify 5: ahora se decide por pedido con `logController`.)
    logController: new LogController({
      disableRequestLogging: config.logLevel !== 'debug' && config.logLevel !== 'trace',
    }),
  });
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
    origin: allowedOrigins(config.webOrigin),
    methods: ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE'],
  });
  await app.register(websocket);

  // Un POST/PUT sin cuerpo pero con `Content-Type: application/json` (por ejemplo los botones "Buscar ahora" o "Reiniciar") no es un error:
  // se toma como `{}`. (Fastify, por defecto, contesta 400 "Body cannot be empty when content-type is set to 'application/json'".)
  // Un JSON mal formado sigue siendo 400.
  app.removeContentTypeParser('application/json');
  app.addContentTypeParser('application/json', { parseAs: 'string' }, (_req, body, done) => {
    const text = typeof body === 'string' ? body : body.toString('utf8');
    if (text.trim() === '') return done(null, {});
    try {
      done(null, JSON.parse(text));
    } catch (err) {
      Object.assign(err as Error, { statusCode: 400 });
      done(err as Error, undefined);
    }
  });

  // Los pedidos que CAMBIAN algo solo se aceptan desde la propia web (o sin `Origin`, como curl): una página cualquiera abierta en el
  // navegador no puede tocar tus keys ni tus settings aunque sepa el puerto.
  const allowed = new Set(allowedOrigins(config.webOrigin));
  app.addHook('onRequest', async (req, reply) => {
    if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') return;
    // Desde la red local el listener ya validó el token (cookie `SameSite=Strict`): es la propia web del celular.
    if (isLanRequest(req.raw)) return;
    const origin = req.headers.origin;
    if (origin && !allowed.has(origin))
      return reply.code(403).send({ error: 'origen no permitido' });
  });

  if (deps.metaSync) {
    const metaSync = deps.metaSync;
    app.get('/api/meta/status', async () => metaSync.status);
    app.post('/api/meta/sync', async () => metaSync.sync());
    // Qué meta se está usando (parche, partidas, cuándo se generó) para «Acerca de».
    app.get('/api/meta/summary', async () => ({
      profile: deps.settings?.get().metaProfile ?? 'standard',
      summary: metaSync.summary(deps.settings?.get().metaProfile ?? 'standard'),
    }));
  }

  if (deps.secrets) {
    const secrets = deps.secrets;
    // Nunca devuelve los valores: solo si están definidos, de dónde salen y los últimos 4 caracteres.
    app.get('/api/secrets', async () => ({
      status: secrets.status(),
      supervised: process.env.NAHIZU_SUPERVISED === '1',
    }));
    app.put('/api/secrets', async (req, reply) => {
      try {
        secrets.update(req.body);
        // Las keys se leen al arrancar: hay que reiniciar para que se apliquen.
        return { status: secrets.status(), requiresRestart: true };
      } catch (err) {
        if (err instanceof SecretsValidationError)
          return reply.code(400).send({ error: 'datos inválidos', issues: err.issues });
        throw err;
      }
    });
    // Cierre limpio pedido por la app de escritorio (código de salida 0). Solo con el secreto de este arranque (`NAHIZU_SHUTDOWN_TOKEN`).
    app.post('/api/shutdown', async (req, reply) => {
      const token = process.env.NAHIZU_SHUTDOWN_TOKEN;
      if (!token || req.headers['x-nahizu-shutdown'] !== token || !deps.onShutdown)
        return reply.code(403).send({ ok: false });
      setTimeout(() => deps.onShutdown?.(), 50);
      return { ok: true };
    });
    app.post('/api/restart', async () => {
      const supervised = process.env.NAHIZU_SUPERVISED === '1';
      if (!supervised && !deps.onRestart) return { ok: true, restarting: false };
      setTimeout(() => (deps.onRestart ?? (() => process.exit(0)))(), 300);
      return { ok: true, restarting: true };
    });
  }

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

  if (config.sim) registerSimRoutes(app, () => deps.sim);

  // Acceso: estado de la sesión del proxy, canje del código (una sola vez) y cierre de sesión.
  app.get(
    '/api/access',
    async () =>
      deps.access?.status() ?? { mode: 'local', signedIn: false, name: null, proxyUrl: '' },
  );
  app.post('/api/access/redeem', async (req, reply) => {
    if (!deps.access || deps.access.mode !== 'proxy')
      return reply
        .code(400)
        .send({ ok: false, message: 'Este modo no usa códigos de invitación.' });
    const code =
      typeof (req.body as { code?: unknown } | null)?.code === 'string'
        ? (req.body as { code: string }).code
        : '';
    if (code.trim().length < 6)
      return reply.code(400).send({ ok: false, message: 'Código inválido o ya usado' });
    const r = await deps.access.redeem(code);
    return reply.code(r.ok ? 200 : 401).send(r);
  });
  // Introducción: lo que se puede detectar del cliente de LoL (modo de ventana). Si no se puede leer, la web explica cómo mirarlo.
  app.get('/api/setup/window-mode', async () => ({
    mode: (await deps.windowMode?.().catch(() => null)) ?? null,
  }));

  // Reportar un problema: texto + captura opcional + estado de la app + log depurado → ticket en el panel de admin.
  app.post('/api/feedback', { bodyLimit: 1_000_000 }, async (req, reply) => {
    const b = (req.body ?? {}) as {
      text?: unknown;
      category?: unknown;
      screenshot?: unknown;
      includeLog?: unknown;
    };
    const text = typeof b.text === 'string' ? b.text.trim() : '';
    if (text.length < 3)
      return reply
        .code(400)
        .send({ ok: false, message: 'Contanos qué pasó (mínimo unas palabras).' });
    if (!deps.access || deps.access.mode !== 'proxy' || !deps.access.status().signedIn)
      return reply.code(400).send({
        ok: false,
        message: 'Para mandar reportes tenés que haber ingresado con tu código.',
      });
    const snap = deps.state?.snapshot ?? null;
    const state = scrub(
      JSON.stringify({
        version: deps.access.appVersion,
        os: process.platform,
        phase: deps.state?.toJSON().phase ?? null,
        mode: snap?.gameMode ?? null,
        settings: deps.settings
          ? { region: deps.settings.get().region, metaProfile: deps.settings.get().metaProfile }
          : null,
      }),
    );
    const log =
      b.includeLog === false
        ? undefined
        : scrub((deps.logTail?.() ?? []).join('\n')).slice(-19_000);
    const payload = {
      text: text.slice(0, 2000),
      category: b.category === 'idea' || b.category === 'otro' ? b.category : 'bug',
      ...(typeof b.screenshot === 'string' &&
      /^data:image\/(jpeg|png|webp);base64,/.test(b.screenshot) &&
      b.screenshot.length <= 390_000
        ? { screenshot: b.screenshot }
        : {}),
      state,
      ...(log ? { log } : {}),
      ...(deps.access.appVersion ? { appVersion: deps.access.appVersion.slice(0, 20) } : {}),
    };
    const ok = await deps.access.post('/api/feedback', payload);
    return ok
      ? { ok: true }
      : reply
          .code(502)
          .send({ ok: false, message: 'No pude mandar el reporte. Probá de nuevo en un rato.' });
  });
  // Diagnóstico: todo lo que hace falta para entender por qué un puntito está en rojo (sin tokens ni claves).
  app.get('/api/diagnostics', async () => {
    const a = deps.access;
    const last = deps.monitor?.lastRun ?? null;
    return {
      mode: a?.mode ?? 'local',
      proxyUrl: a?.proxyUrl ?? '',
      appVersion: a?.appVersion ?? null,
      signedIn: a?.status().signedIn ?? false,
      name: a?.status().name ?? null,
      connections: deps.state?.connections ?? null,
      details: deps.state?.connectionDetails ?? {},
      lastRiotError: deps.monitor?.lastRiotError ?? null,
      lastProxyError: a?.calls.lastError ?? null,
      lastCheck: last,
      calls: a?.calls.recent(15) ?? [],
      logDir: deps.logDir ?? null,
    };
  });
  app.post('/api/diagnostics/test', async () => {
    if (!deps.monitor)
      return {
        ok: true,
        steps: [],
        message: 'En desarrollo se usan tus keys locales: no hay proxy que probar.',
      };
    const steps = await deps.monitor.check({ probeLlm: true });
    return { ok: steps.length > 0 && steps.every((s) => s.ok), steps };
  });
  app.post('/api/diagnostics/open-logs', async (_req, reply) => {
    const dir = deps.logDir;
    if (!dir)
      return reply
        .code(404)
        .send({ ok: false, message: 'No sé dónde están los logs en este modo.' });
    const cmd =
      process.platform === 'win32'
        ? 'explorer'
        : process.platform === 'darwin'
          ? 'open'
          : 'xdg-open';
    try {
      const child = spawn(cmd, [dir], { detached: true, stdio: 'ignore' });
      child.on('error', () => {});
      child.unref();
      return { ok: true, dir };
    } catch {
      return reply.code(500).send({ ok: false, message: 'No pude abrir la carpeta.', dir });
    }
  });
  app.post('/api/access/logout', async () => {
    deps.access?.signOut();
    return deps.access?.status();
  });

  // Detalle de una partida del perfil (rival de línea) y "Jugaste con" (compañeros que se repiten). Salen de tu propio cliente.
  app.get<{ Params: { id: string } }>('/api/profile/match/:id', async (req, reply) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) return reply.code(400).send({ error: 'id inválido' });
    const d = (await deps.profile?.detail(id)) ?? null;
    return d ? d : reply.code(404).send({ error: 'No pude leer esa partida del cliente.' });
  });
  app.get(
    '/api/profile/duos',
    async () => (
      deps.telemetry?.note('feature', 'duo'),
      { duos: (await deps.profile?.duos()) ?? [] }
    ),
  );

  // Perfil: rango, últimas 20 partidas e historial de LP (de la LCU: sin key de Riot). `?force=1` ignora lo guardado.
  app.get<{ Querystring: { force?: string } }>('/api/profile', async (req) => {
    const svc = deps.profile;
    if (!svc)
      return {
        available: false,
        reason: 'El perfil no está disponible.',
        summoner: null,
        ranked: [],
        highest: null,
        matches: [],
        lpHistory: [],
        updatedAt: Date.now(),
      };
    return svc.get(req.query.force === '1');
  });

  // Buscador: perfil de cualquier jugador por Riot ID (account-v1 → league-v4 → match-v5). Solo datos públicos.
  app.get<{ Querystring: { riotId?: string } }>('/api/lookup', async (req, reply) => {
    const r = await (deps.lookup?.lookup(req.query.riotId ?? '') ??
      Promise.resolve({
        ok: false as const,
        code: 'no_key' as const,
        message: 'La búsqueda de jugadores no está disponible.',
      }));
    if (r.ok) return r.profile;
    // 200 con `error`: «no encontré la cuenta» es un resultado normal de buscar, no una falla (y no ensucia la consola del navegador).
    return reply.code(200).send({ error: r.message, code: r.code });
  });

  // Fin de partida: el último análisis, el historial («Mis partidas»), el progreso entre partidas y el foco para la próxima.
  app.get('/api/postgame/latest', async () => {
    const l = deps.postgame?.latest() ?? null;
    return { latest: l?.analysis ?? null, id: l?.id ?? null };
  });
  app.get('/api/postgame', async () => ({
    games: deps.postgame?.list() ?? [],
    progress: deps.postgame?.progress() ?? [],
    focus: deps.postgame?.focus() ?? null,
  }));
  app.get<{ Params: { id: string } }>('/api/postgame/:id', async (req, reply) => {
    const id = Number(req.params.id);
    const a = Number.isInteger(id) && id > 0 ? (deps.postgame?.get(id) ?? null) : null;
    return a ? a : reply.code(404).send({ error: 'No encuentro esa partida en tu historial.' });
  });

  // Voz a texto y asistente. El audio se manda tal cual al proveedor (Whisper) y no se guarda.
  app.addContentTypeParser(
    /^audio\//,
    { parseAs: 'buffer', bodyLimit: 4 * 1024 * 1024 },
    (_req, body, done) => done(null, body),
  );
  // ¿Hay IA para pasar la voz a texto? (la web decide si graba el audio o usa el reconocimiento del navegador)
  app.get('/api/voice', async () => ({ stt: !!deps.stt }));
  app.post('/api/stt', async (req, reply) => {
    deps.telemetry?.note('feature', 'voice');
    if (!deps.stt)
      return reply.code(503).send({ error: 'No hay IA configurada para pasar tu voz a texto.' });
    const audio = req.body as Buffer;
    if (!Buffer.isBuffer(audio) || audio.length < 800)
      return reply
        .code(400)
        .send({ error: 'No se escuchó nada: mantené apretada la tecla mientras hablás.' });
    try {
      return { text: await deps.stt(audio, String(req.headers['content-type'] ?? 'audio/webm')) };
    } catch {
      return reply
        .code(502)
        .send({ error: 'No pude pasar tu voz a texto. Probá de nuevo o escribí la pregunta.' });
    }
  });
  app.post('/api/assistant', async (req, reply) => {
    deps.telemetry?.note('feature', 'assistant');
    const q = z
      .object({
        question: z.string().min(2).max(300),
        // Timers de hechizos que anotó el jugador (viven en la pantalla): el segundo de partida en que vuelve cada uno.
        timers: z
          .array(
            z.object({
              champion: z.string().max(40),
              spell: z.string().max(30),
              endsAt: z.number(),
            }),
          )
          .max(20)
          .default([]),
      })
      .safeParse(req.body);
    if (!q.success || !deps.assistant)
      return reply.code(400).send({ error: 'Escribí una pregunta.' });
    return deps.assistant(q.data);
  });

  // Objetivos semanales: ver, agregar, editar y descartar.
  if (deps.goals) {
    const goals = deps.goals;
    const GoalBody = z.object({ type: GoalTypeSchema, target: z.number().min(0).max(1000) });
    app.get('/api/goals', async () => goals.summary());
    app.post('/api/goals', async (req, reply) => {
      const b = GoalBody.safeParse(req.body);
      if (!b.success) return reply.code(400).send({ error: 'Objetivo inválido.' });
      if (!goals.add(b.data.type, b.data.target))
        return reply
          .code(409)
          .send({ error: 'Ya tenés 3 objetivos o ese objetivo ya está en tu lista.' });
      return goals.summary();
    });
    app.patch<{ Params: { id: string } }>('/api/goals/:id', async (req, reply) => {
      const b = z.object({ target: z.number().min(0).max(1000) }).safeParse(req.body);
      if (!b.success || !goals.edit(Number(req.params.id), b.data.target))
        return reply.code(400).send({ error: 'No pude cambiar ese objetivo.' });
      return goals.summary();
    });
    app.delete<{ Params: { id: string } }>('/api/goals/:id', async (req, reply) =>
      goals.dismiss(Number(req.params.id))
        ? goals.summary()
        : reply.code(404).send({ error: 'No encuentro ese objetivo.' }),
    );
  }

  // Red local (celular como segundo monitor): estado, IPs candidatas, URL con el token para el QR y rotación del token.
  // Solo desde esta misma PC (el listener de la red local bloquea `/api/lan*`).
  if (deps.lan) {
    const lan = deps.lan;
    const info = () => {
      const st = lan.server.status();
      return {
        ...st,
        addresses: lan.server.addresses(),
        url: st.running && st.ip ? `http://${st.ip}:${st.port}/?t=${lan.token.current}` : null,
      };
    };
    app.get('/api/lan', async () => info());
    app.post('/api/lan/rotate', async () => {
      lan.token.rotate();
      return info();
    });
  }

  // Imágenes de Data Dragon para la tarjeta de fin de partida (el canvas necesita CORS): solo ese host, nada más.
  app.get<{ Querystring: { u?: string } }>('/api/img', async (req, reply) => {
    let url: URL;
    try {
      url = new URL(req.query.u ?? '');
    } catch {
      return reply.code(400).send({ error: 'URL inválida' });
    }
    if (
      url.protocol !== 'https:' ||
      url.hostname !== 'ddragon.leagueoflegends.com' ||
      !url.pathname.startsWith('/cdn/')
    )
      return reply.code(400).send({ error: 'Solo imágenes de Data Dragon.' });
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(10_000) });
      if (!res.ok || !(res.headers.get('content-type') ?? '').startsWith('image/'))
        return reply.code(502).send({ error: 'No pude traer la imagen.' });
      return reply
        .header('content-type', res.headers.get('content-type')!)
        .header('cache-control', 'public, max-age=86400')
        .send(Buffer.from(await res.arrayBuffer()));
    } catch {
      return reply.code(502).send({ error: 'No pude traer la imagen.' });
    }
  });

  // Rutas de apertura del jungla (campeón y lado del mapa): top 3 con su n, winrate y minuto del primer gank/cangrejo.
  app.get<{ Params: { id: string }; Querystring: { side?: string; profile?: string } }>(
    '/api/jungle/:id',
    async (req, reply) => {
      const id = Number(req.params.id);
      if (!deps.jungle || !Number.isInteger(id) || id <= 0)
        return reply.code(404).send({ error: 'Sin datos.' });
      const side = req.query.side === 'red' ? 'red' : req.query.side === 'blue' ? 'blue' : null;
      return deps.jungle.routes(
        id,
        side,
        req.query.profile === 'high_elo' ? 'high_elo' : 'standard',
      );
    },
  );

  // Aumentos de Arena y ARAM Caos (de la meta guardada): `?mode=CHERRY|KIWI&champion=ID`. Solo recomienda; nunca elige.
  app.get<{ Querystring: { mode?: string; champion?: string } }>(
    '/api/augments',
    async (req, reply) => {
      const profile = augmentProfileForMode(req.query.mode ?? '');
      const id = Number(req.query.champion);
      if (!deps.augments || !profile || !Number.isInteger(id) || id <= 0)
        return reply.code(404).send({ error: 'Sin aumentos para este modo.' });
      return deps.augments.advice(profile, id);
    },
  );

  // Resumen del parche: qué cambió desde el parche anterior y qué de eso te afecta.
  app.get('/api/patch', async () => ({
    summary: (await deps.patchSummary?.summary().catch(() => null)) ?? null,
  }));

  // Explorador de campeones: perfiles con datos, tier list por rol y detalle de un campeón (todo de la meta guardada).
  const PROFILES = ['standard', 'high_elo', 'aram', 'mayhem', 'urf'] as const;
  const profileOf = (q: string | undefined) =>
    (PROFILES as readonly string[]).includes(q ?? '')
      ? (q as (typeof PROFILES)[number])
      : 'standard';
  const patchOf = (q: string | undefined) => (q === 'previous' ? 'previous' : 'current');
  app.get('/api/champions/profiles', async () => {
    const profiles = deps.explorer?.profiles() ?? [];
    return {
      profiles: profiles.map((p) => ({
        ...p,
        patches: deps.explorer?.patchOptions(p.profile) ?? [],
      })),
    };
  });
  app.get<{ Querystring: { profile?: string; role?: string; patch?: string } }>(
    '/api/champions',
    async (req) => {
      const role = req.query.role ? req.query.role.toUpperCase() : null;
      return (
        deps.explorer?.tierList(profileOf(req.query.profile), role, patchOf(req.query.patch)) ?? {
          patch: '',
          rows: [],
        }
      );
    },
  );
  app.get<{
    Params: { id: string; role: string };
    Querystring: { profile?: string; patch?: string };
  }>('/api/champions/:id/:role', async (req, reply) => {
    const id = Number(req.params.id);
    if (!deps.explorer || !Number.isInteger(id) || id <= 0)
      return reply.code(404).send({ error: 'No tengo datos de ese campeón.' });
    return deps.explorer.detail(
      id,
      req.params.role.toUpperCase(),
      profileOf(req.query.profile),
      patchOf(req.query.patch),
    );
  });

  // Cara a cara: mi campeón contra cada rival (de la meta guardada). `?opponents=1,2,3`.
  app.get<{
    Params: { id: string; role: string };
    Querystring: { profile?: string; opponents?: string };
  }>('/api/champions/:id/:role/vs', async (req, reply) => {
    const id = Number(req.params.id);
    const opponents = (req.query.opponents ?? '')
      .split(',')
      .map(Number)
      .filter((n) => Number.isInteger(n) && n > 0)
      .slice(0, 10);
    if (!deps.explorer || !Number.isInteger(id) || id <= 0)
      return reply.code(404).send({ error: 'No tengo datos de ese campeón.' });
    return deps.explorer.matchupsVs(
      id,
      req.params.role.toUpperCase(),
      opponents,
      profileOf(req.query.profile),
    );
  });

  // Build personal: mis campeones con partidas, la tabla de un campeón/rol y «actualizar mis partidas».
  app.get('/api/personal', async () => ({
    total: deps.personal?.total() ?? 0,
    running: deps.personal?.running ?? false,
    champions: deps.personal?.champions() ?? [],
  }));
  app.get<{ Params: { id: string; role: string } }>(
    '/api/personal/:id/:role',
    async (req, reply) => {
      const id = Number(req.params.id);
      if (!deps.personal || !Number.isInteger(id) || id <= 0)
        return reply.code(404).send({ error: 'Sin datos de ese campeón.' });
      return deps.personal.table(id, req.params.role.toUpperCase());
    },
  );
  app.post('/api/personal/collect', async (_req, reply) => {
    if (!deps.collectMine) return reply.code(404).send({ error: 'No disponible.' });
    const r = await deps.collectMine().catch(() => null);
    return r ?? { added: 0, already: 0, skipped: 0, unavailable: true };
  });

  app.get('/api/ddragon/status', async () => ddragon.status());

  // Ítems: por defecto solo los comprables en la Grieta; `?all=1` trae TODOS (comprables o no) y `?lite=1` los devuelve livianos
  // (nombre, ícono, tipo): es lo que usa la web para no mostrar nunca un número pelado.
  app.get<{
    Params: { locale: string };
    Querystring: { kind?: string; all?: string; lite?: string };
  }>('/api/ddragon/:locale/items', async (req, reply) => {
    const data = ddragon.get(req.params.locale);
    if (!data) return reply.code(404).send({ error: 'locale no disponible' });
    const { kind, all, lite } = req.query;
    let list = all === '1' || lite === '1' ? data.items : data.items.filter((i) => i.purchasable);
    if (kind) list = list.filter((i) => i.kind === kind);
    return lite === '1' ? list.map(toItemLite) : list;
  });

  // Pasiva y habilidades de un campeón (por su clave numérica): íconos y descripciones de Data Dragon, para los tooltips y el orden de subida.
  app.get<{ Params: { locale: string; key: string } }>(
    '/api/ddragon/:locale/abilities/:key',
    async (req, reply) => {
      const data = ddragon.get(req.params.locale);
      if (!data) return reply.code(404).send({ error: 'locale no disponible' });
      const champ = data.champions.find((c) => c.key === Number(req.params.key));
      if (!champ) return reply.code(404).send({ error: 'campeón desconocido' });
      return (await deps.abilities?.get(champ.id)) ?? [];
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
      log.debug({ cmd: cmd.data }, 'comando WS');
      try {
        deps.onCommand?.(cmd.data);
      } catch (err) {
        log.warn({ err: String(err) }, 'comando WS: falló');
      }
    });
  });

  return { app, hub, state, settings };
}

/**
 * Orígenes de la web que pueden llamar a la API: el configurado y sus equivalentes de loopback (`localhost`, `127.0.0.1`, `[::1]`, mismo puerto).
 * Sin esto, abrir la app como `http://127.0.0.1:3000` (la IP que imprime el server) bloquea el `PUT /api/settings` por CORS y
 * ajustes como la tecla de Destello nunca llegaban al server.
 */
export function allowedOrigins(webOrigin: string): string[] {
  // El webview de la app de escritorio (Tauri 2) sirve la web desde estos orígenes.
  const tauri = ['http://tauri.localhost', 'https://tauri.localhost', 'tauri://localhost'];
  try {
    const u = new URL(webOrigin);
    if (!['localhost', '127.0.0.1', '[::1]', '::1'].includes(u.hostname))
      return [webOrigin, ...tauri];
    return [
      ...['localhost', '127.0.0.1', '[::1]'].map(
        (h) => `${u.protocol}//${h}${u.port ? `:${u.port}` : ''}`,
      ),
      ...tauri,
    ];
  } catch {
    return [webOrigin, ...tauri];
  }
}
