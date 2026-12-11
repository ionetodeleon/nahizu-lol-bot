import path from 'node:path';
import fs from 'node:fs';
import { EventAudit } from './liveclient/event-audit';
import { buildApp } from './app';
import { findRepoRoot, loadConfig } from './config';
import { DdragonClient } from './ddragon/client';
import { offlineFetch } from './ddragon/offline';
import { DdragonService } from './ddragon/service';
import {
  CALLOUT_SPELLS,
  buildAssistantContext,
  createItemIndex,
  normalizeItemId,
  rosterFromSnapshot,
} from '@lolcoach/shared';
import { withInferredRoles } from './lcu/champ-select';
import { LcuService } from './lcu/service';
import { LiveClientService } from './liveclient/service';
import { createLogger } from './logger';
import { LogRing } from './telemetry/logbuf';
import { Telemetry } from './telemetry/telemetry';
import { openDb } from './db';
import { LlmItemAdvisor } from './llm/advisor';
import { LlmClient } from './llm/client';
import { RecommendationLog } from './llm/rec-log';
import { MetaService } from './meta/provider';
import { MetaStore } from './meta/store';
import { MetaSync } from './meta/sync';
import { loadScenario } from './mock/fixture';
import { MockService } from './mock/service';
import {
  AccessStore,
  DEFAULT_PROXY_URL,
  accessMode,
  proxyLlmFetch,
  proxyRiotFetch,
} from './access/store';
import OpenAI from 'openai';
import { ChampionSpells } from './matchup/spells';
import { ChampionAbilities } from './ddragon/abilities';
import { MatchupService } from './matchup/service';
import { DraftService } from './draft/service';
import { ChampionExplorer } from './explorer/service';
import { DdragonStore } from './ddragon/store';
import { PatchService } from './patch/service';
import { JungleRoutes } from './jungle/service';
import { AugmentCatalog } from './augments/catalog';
import { AugmentService } from './augments/service';
import { SIM_AUGMENTS } from './sim/augments-sim';
import { GoalsService } from './goals/service';
import { LanServer } from './lan/server';
import { LanToken } from './lan/token';
import { PersonalService } from './personal/service';
import { PostGameService } from './postgame/service';
import { ProfileService } from './profile/service';
import { FakeLcu } from './sim/fake-lcu';
import { fakeLpPoints } from './sim/fake-profile';
import { seedSimMeta } from './sim/seed-meta';
import { SimService } from './sim/service';
import { GamePipeline } from './pipeline';
import { ScoutingService } from './scouting/service';
import { LookupService } from './lookup/service';
import { fakeLookupApi } from './sim/fake-lookup';
import { PreGameService } from './pregame/service';
import { RuneAdvisor } from './pregame/rune-advisor';
import { patchOf } from './riot/endpoints';
import { setupRiot } from './riot/setup';
import { runAssistant, runAssistantIdle } from './assistant/run';
import { ProxyMonitor, riotAction } from './access/monitor';
import { SecretsStore, applySecrets } from './settings/secrets';
import { SettingsStore } from './settings/store';
import { StateStore } from './state';

const baseConfig = loadConfig();
// Keys guardadas localmente desde la pantalla de configuración (las variables de entorno explícitas ganan).
const secrets = new SecretsStore(path.join(baseConfig.dataDir, 'secrets.json'), process.env, (m) =>
  console.warn(m),
);
const config = applySecrets(baseConfig, secrets.values());
const logRing = new LogRing();
const log = createLogger(config, logRing);

// Acceso: en la app instalada, Riot y la IA salen por el proxy compartido con un código de invitación (sin keys en la PC);
// en desarrollo (o con ACCESS_MODE=local) se usan las keys propias.
const mode = accessMode(process.env, config.sim);
const access = new AccessStore(
  path.join(config.dataDir, 'access.json'),
  mode,
  process.env.PROXY_URL || DEFAULT_PROXY_URL,
  fetch,
  process.env.NAHIZU_APP_VERSION || null,
  log,
);
// Versión mínima obligatoria (la publica el proxy en /api/health): al abrir y cada 2 horas.
void access.refreshMinVersion();
setInterval(() => void access.refreshMinVersion(), 2 * 3600_000).unref();

// Un rechazo o una excepción sin atrapar se loguea y el server sigue (es una app local de uso continuo: no se cae por un fallo suelto).
process.on('unhandledRejection', (reason) => {
  log.error(
    { err: reason instanceof Error ? reason : String(reason) },
    'Promesa rechazada sin atrapar (el server sigue)',
  );
});
process.on('uncaughtException', (err) => {
  log.error({ err }, 'Excepción sin atrapar (el server sigue)');
});

const ddragon = new DdragonService({
  dataDir: config.dataDir,
  // La locale de la UI primero; en_US queda cacheada para el prompt del LLM.
  locales: [...new Set([config.ddragonLocale, 'en_US'])],
  log,
  ...(config.ddragonOffline
    ? {
        client: new DdragonClient({
          fetch: offlineFetch(path.join(config.fixturesDir, 'ddragon')),
        }),
      }
    : {}),
});

const db = openDb(config.dataDir);
const settings = new SettingsStore(
  path.join(config.dataDir, 'settings.json'),
  config.riotPlatform,
  (m) => log.warn(m),
);
const state = new StateStore(config);
// Meta: estadísticas reales (base compartida con `pnpm meta:collect`); sin datos suficientes el motor usa solo la heurística.
const currentPatch = () => {
  const v = ddragon.status().version;
  return v ? patchOf(v) : '';
};
const metaStore = new MetaStore(db, { minSample: config.meta.minSample });
const meta = new MetaService(metaStore, currentPatch, Date.now, () => settings.get().metaProfile);
// Champ select: roles estimados de los enemigos y rival de línea (usa la meta si conoce al campeón; si no, sus clases de Data Dragon).
state.champSelectEnricher = (s) => {
  const champions = ddragon.get(config.ddragonLocale)?.champions ?? [];
  return withInferredRoles(s, {
    championOf: (id) => champions.find((c) => c.key === id),
    roleCounts: (id) => metaStore.roleCounts(id),
  });
};
// Capa LLM (opcional): elige entre las candidatas del motor. Sin key, o si falla, la app sigue con la heurística.
// (El asesor necesita avisarle al pipeline cuando llega una respuesta, y el pipeline necesita al asesor: se enlazan por esta referencia.)
const ref: { pipeline?: GamePipeline } = {};
// En el simulador la IA es una falsa que vive en este mismo server (`/api/dev/llm`): no hace falta key ni se gasta nada.
const llmKey = config.sim ? 'sim-fake-key' : mode === 'proxy' ? 'via-proxy' : config.llmApiKey;
const llmClient = llmKey
  ? new LlmClient({
      apiKey: llmKey,
      baseUrl: config.sim ? `http://127.0.0.1:${config.port}/api/dev/llm/v1` : config.llmBaseUrl,
      model: config.sim ? 'sim' : config.llmModel,
      log,
      // Por el proxy: el SDK apunta a `<proxy>/api/llm/v1` y cada pedido lleva el token de la sesión (puede cambiar sin reiniciar).
      ...(mode === 'proxy'
        ? {
            openai: new OpenAI({
              apiKey: 'via-proxy',
              baseURL: `${access.proxyUrl}/api/llm/v1`,
              fetch: proxyLlmFetch(access),
              maxRetries: 0,
              timeout: 25_000,
            }),
          }
        : {}),
    })
  : undefined;
const advisor = llmClient
  ? new LlmItemAdvisor({
      client: llmClient,
      log,
      onStatus: (s) => state.setConnection('llm', s, s === 'connected' ? null : undefined),
      onResult: () => ref.pipeline?.refresh(),
      // El simulador no espera: la IA falsa responde al instante y se puede consultar seguido.
      ...(config.sim ? { debounceMs: 150, minIntervalMs: 0 } : {}),
      ...(config.llmPrice ? { pricePerMillion: config.llmPrice } : {}),
    })
  : undefined;
const postgame = new PostGameService(db, () => metaStore.benchRows());
// Build personal: mis partidas ranked (match-v5) como un perfil aparte que nunca se publica; «Para vos» compara con el promedio de la meta.
let personalIndexMemo: { src: unknown; index: ReturnType<typeof createItemIndex> } | undefined;
const personal = new PersonalService({
  store: metaStore,
  api: () => riot?.api,
  items: () => {
    const d = ddragon.get(config.ddragonLocale);
    if (!d) return undefined;
    if (personalIndexMemo?.src !== d.items)
      personalIndexMemo = { src: d.items, index: createItemIndex(d.items) };
    return personalIndexMemo.index;
  },
  champions: () => {
    const list = ddragon.get(config.ddragonLocale)?.champions;
    return list ? new Map(list.map((c) => [c.key, c])) : undefined;
  },
  profile: () => settings.get().metaProfile,
  currentPatch,
  log,
});
const personalNames = {
  keystone: (id: number) =>
    ddragon
      .get(config.ddragonLocale)
      ?.runes.flatMap((t) => t.slots.flat())
      .find((r) => r.id === id)?.name ?? `runa ${id}`,
  spells: (pair: string) =>
    pair
      .split(',')
      .map(
        (n) =>
          ddragon.get(config.ddragonLocale)?.spells.find((s) => s.key === Number(n))?.name ?? n,
      )
      .join(' + '),
  item: (id: number) =>
    ddragon.get(config.ddragonLocale)?.items.find((i) => i.id === id)?.name ?? `ítem ${id}`,
};
/** Baja mis partidas nuevas (en segundo plano, sin molestar); sin sesión, sin key o con la opción apagada no hace nada. */
const collectMine = async (limit?: number) => {
  const puuid = state.summoner?.puuid;
  if (!puuid || settings.get().personalBuild === false) return null;
  return personal.collect(settings.get().region, puuid, limit ?? config.personalMatches);
};
/** `live-events.log` (junto a `server.log`): eventos de la Live API que la app no conoce y el aviso de las Larvas. Solo local; se recorta al pasar de 500 KB. */
const eventAudit = process.env.NAHIZU_LOG_DIR
  ? new EventAudit((line) => {
      const f = path.join(process.env.NAHIZU_LOG_DIR!, 'live-events.log');
      try {
        fs.mkdirSync(path.dirname(f), { recursive: true });
        if (fs.existsSync(f) && fs.statSync(f).size > 500_000) fs.writeFileSync(f, '');
        fs.appendFileSync(f, `${line}\n`);
      } catch {
        /* sin disco no hay log, y la partida sigue */
      }
    })
  : undefined;
const pipeline = new GamePipeline(
  state,
  ddragon,
  config.ddragonLocale,
  meta,
  log,
  advisor,
  new RecommendationLog(db),
  postgame,
  {
    itemBadge: (c, r, n, id, name) => personal.itemBadge(c, r, n, id, name),
    onGameEnd: () => void collectMine().catch(() => {}),
  },
  eventAudit,
);
ref.pipeline = pipeline;
const telemetry = new Telemetry(access, () => settings.get().telemetry);
telemetry.note('feature', 'app_open');
setInterval(() => void telemetry.flush(), 6 * 3600_000).unref();
pipeline.onAnalyzed = (i) => {
  telemetry.note('game', 'analyzed');
  if (i.mode) telemetry.note('mode', i.mode);
  if (i.championId) telemetry.note('champion', String(i.championId));
};
let lcu: LcuService | undefined;
const fakeLcu = config.sim ? new FakeLcu() : undefined;
let sim: SimService | undefined;

// Champ select → runas, hechizos e item set recomendados, e importación al cliente (manual o automática al bloquear, si se confirmó).
let itemIndexMemo: { src: unknown; index: ReturnType<typeof createItemIndex> } | undefined;
// Meta compartida: descarga los agregados que publica el autor (sin key de Riot). Se ignora en instalaciones que recolectan sus propios datos.
const metaSync = new MetaSync({
  store: metaStore,
  dataDir: config.dataDir,
  currentPatch,
  baseUrl: config.metaSync.baseUrl,
  enabled: config.metaSync.enabled && !config.mock,
  log,
});
const pregame = new PreGameService({
  state,
  deps: {
    store: metaStore,
    meta,
    patch: currentPatch,
    personalBadges: (c, r, n) =>
      settings.get().personalBuild === false ? [] : personal.badges(c, r, n, personalNames),
  },
  data: () => {
    const d = ddragon.get(config.ddragonLocale);
    if (!d) return undefined;
    if (itemIndexMemo?.src !== d.items)
      itemIndexMemo = { src: d.items, index: createItemIndex(d.items) };
    return { champions: d.champions, items: itemIndexMemo.index, runes: d.runes };
  },
  settings,
  client: () => fakeLcu ?? lcu?.api ?? null,
  runeAdvisor: llmClient
    ? new RuneAdvisor(llmClient, { onResult: () => pregame.refresh(), log })
    : undefined,
  log,
});
// Los listeners corren dentro de los handlers del cliente de LoL y del juego: una falla acá se loguea, nunca los tira.
const safe = (label: string, fn: () => void) => {
  try {
    fn();
  } catch (err) {
    log.warn({ err: String(err) }, `${label}: falló`);
  }
};
state.champSelectListener = (s) => {
  safe('Champ select', () => pregame.onChampSelect(s));
  safe('Draft', () => draft.onChampSelect(s));
  safe('Matchup', () => matchup.onChampSelect(s));
};
settings.onChange(() => {
  safe('Settings', () => pregame.onSettings());
  safe('Settings', () => ref.pipeline?.refresh()); // p. ej. cambió el perfil de la meta: se recalcula la build ya
});

// Perfil del jugador: rango y partidas recientes salen de la LCU (o del cliente falso del simulador), sin key de Riot.
const profile = new ProfileService({
  db,
  bench: () => metaStore.benchRows(),
  source: () => fakeLcu ?? lcu?.api ?? null,
  summoner: () => state.summoner,
  log,
});
const draft = new DraftService({
  state,
  store: metaStore,
  champions: () => ddragon.get(config.ddragonLocale)?.champions ?? [],
  currentPatch,
  profile: () => settings.get().metaProfile,
  player: () => profile.get(false),
  minSample: config.meta.minSample,
  log,
});
const matchup = new MatchupService({
  state,
  db,
  store: metaStore,
  spells: new ChampionSpells({
    dataDir: config.dataDir,
    client: new DdragonClient(
      config.ddragonOffline
        ? { fetch: offlineFetch(path.join(config.fixturesDir, 'ddragon')) }
        : {},
    ),
    version: () => ddragon.status().version,
    locale: config.ddragonLocale,
    log,
  }),
  champions: () => ddragon.get(config.ddragonLocale)?.champions ?? [],
  currentPatch,
  profile: () => settings.get().metaProfile,
  llm: () => llmClient ?? null,
  minSample: config.meta.minSample,
  log,
});
if (fakeLcu && profile.lpHistory('sim').length === 0)
  for (const p of fakeLpPoints()) profile.recordLp('sim', p, p.at);

// El server de la red local necesita `app` y la API necesita al server: se enlazan por esta referencia.
const lanToken = new LanToken(config.dataDir);
const lanRef: { server?: LanServer } = {};
// Catálogo de aumentos (nombres es_MX): en el simulador, la lista de prueba; en la app real, CommunityDragon con caché semanal.
const augmentCatalog = new AugmentCatalog({
  dataDir: config.dataDir,
  locale: config.ddragonLocale,
  ...(config.sim ? { offline: SIM_AUGMENTS } : {}),
  log,
});
void augmentCatalog.refresh();

const shutdownRef: { fn?: () => void } = {};
const { app } = await buildApp({
  onShutdown: () => shutdownRef.fn?.(),
  config,
  log,
  ddragon,
  abilities: new ChampionAbilities({
    dataDir: config.dataDir,
    client: new DdragonClient(
      config.ddragonOffline
        ? { fetch: offlineFetch(path.join(config.fixturesDir, 'ddragon')) }
        : {},
    ),
    version: () => ddragon.status().version,
    locale: config.ddragonLocale,
    log,
  }),
  state,
  settings,
  secrets,
  metaSync,
  access,
  get monitor() {
    return monitor;
  },
  logDir: process.env.NAHIZU_LOG_DIR,
  telemetry,
  windowMode: async () =>
    fakeLcu ? fakeLcu.windowMode() : ((await lcu?.api?.windowMode()) ?? null),
  logTail: () => logRing.tail(80),
  profile,
  get lookup() {
    return lookup; // se crea más abajo (necesita el cliente de Riot)
  },
  postgame,
  personal,
  collectMine,
  explorer: new ChampionExplorer(metaStore, currentPatch),
  goals: new GoalsService(db, postgame),
  jungle: new JungleRoutes(metaStore, currentPatch),
  augments: new AugmentService(metaStore, currentPatch, () => augmentCatalog.get()),
  ...(llmClient ? { stt: (audio: Buffer, mime: string) => llmClient.transcribe(audio, mime) } : {}),
  assistant: async ({ question, timers }) => {
    const snap = state.snapshot;
    if (!snap) return runAssistantIdle();
    const d = ddragon.get(config.ddragonLocale);
    const items = d?.items ?? [];
    const spellName = (k: string) => CALLOUT_SPELLS.find((x) => x.key === k)?.name ?? k;
    const ctx = buildAssistantContext({
      snapshot: snap,
      recommendation: state.recommendation,
      threat: state.threat,
      pregame: state.pregame,
      matchup: state.matchup,
      itemName: (id) => items.find((i) => i.id === normalizeItemId(id))?.name ?? 'un ítem',
      spellName: (id) => d?.spells.find((s) => s.key === id)?.name ?? `hechizo ${id}`,
      runeName: (id) => personalNames.keystone(id),
      timers: timers.map((t) => ({ ...t, spell: spellName(t.spell) })),
      profile: settings.get().metaProfile,
    });
    return runAssistant({
      question,
      ctx,
      roster: rosterFromSnapshot(snap),
      nowSec: snap.gameTime,
      llm: llmClient,
    });
  },
  lan: {
    token: lanToken,
    get server() {
      return lanRef.server!;
    },
  },
  patchSummary: new PatchService({
    store: new DdragonStore(config.dataDir),
    meta: metaStore,
    locale: () => config.ddragonLocale,
    version: () => ddragon.status().version,
    championName: (id) =>
      ddragon.get(config.ddragonLocale)?.champions.find((c) => c.key === id)?.name ?? `#${id}`,
    myChampions: async () => {
      const ids = new Set<number>(
        personal
          .champions()
          .slice(0, 10)
          .map((c) => c.championId),
      );
      const p = await profile.get(false).catch(() => null);
      for (const m of p?.masteries ?? []) ids.add(m.championId);
      const counts = new Map<number, number>();
      for (const m of p?.matches ?? [])
        counts.set(m.championId, (counts.get(m.championId) ?? 0) + 1);
      for (const [id, n] of counts) if (n >= 2) ids.add(id);
      return ids;
    },
    log,
  }),
  get sim() {
    return sim;
  },
  onCommand: (cmd) => {
    if (cmd.type === 'import') telemetry.note('feature', `import_${cmd.what}`);
    if (cmd.type === 'recalculate') pipeline.recalculate();
    else pregame.command(cmd);
  },
});

// Cliente de Riot (meta y scouting): solo si hay key; se verifica en segundo plano.
const riot = await setupRiot({
  limits: config.riotLimits,
  apiKey: mode === 'proxy' ? 'via-proxy' : config.riotApiKey,
  platform: settings.get().region,
  db,
  state,
  log,
  ...(mode === 'proxy'
    ? {
        overrides: {
          fetch: proxyRiotFetch(access),
          authMessage: (st: number) =>
            access.token()
              ? `El servidor de acceso rechazó tu sesión (${st}).`
              : 'Falta tu código de invitación.',
          onError: (e: { status: number; message: string }) =>
            state.setConnection('riotApi', 'disconnected', {
              reason: e.message,
              action: riotAction(e.status),
            }),
        },
      }
    : {}),
});
// En modo proxy: los puntitos de Riot e IA salen de verificar el proxy con tu código (y se reintenta sola).
if (mode === 'proxy' && !config.sim) state.setConnection('llm', 'connecting');
const monitor =
  mode === 'proxy' && !config.sim
    ? new ProxyMonitor({
        access,
        state,
        riot: () => riot?.api,
        platform: () => settings.get().region,
        llmModel: config.llmModel,
        log,
      })
    : undefined;
monitor?.start();
// Al entrar o salir con un código: se vuelve a comprobar el acceso y se recalcula lo que depende de la IA/meta.
access.onChange(() => {
  if (!monitor) void riot?.api.platformStatus(settings.get().region).catch(() => {});
  ref.pipeline?.refresh();
});

// Scouting de los rivales con nombre visible (rango, maestría, partidas recientes → etiquetas). Sin key de Riot no hace nada.
const scouting = new ScoutingService({
  api: riot?.api,
  state,
  platform: () => settings.get().region,
  champions: () => {
    const list = ddragon.get(config.ddragonLocale)?.champions;
    return list ? new Map(list.map((c) => [c.key, c])) : undefined;
  },
  log,
});
const lookup = new LookupService({
  api: fakeLcu ? fakeLookupApi : riot?.api,
  platform: () => settings.get().region,
  log,
});
state.snapshotListener = (snap) => safe('Scouting', () => scouting.onSnapshot(snap));

let liveClient: LiveClientService | undefined;
let mock: MockService | undefined;

if (config.sim && fakeLcu) {
  sim = new SimService({
    state,
    pipeline,
    data: () => ddragon.get(config.ddragonLocale),
    dir: config.scenariosDir,
    initial: config.mockScenario,
    lcu: fakeLcu,
    log,
  });
} else if (config.mock) {
  // MOCK=1: se reproducen fixtures por el mismo pipeline; no se toca el cliente real.
  const scenario = await loadScenario(config.fixturesDir, config.mockScenario);
  mock = new MockService({
    state,
    pipeline,
    scenario,
    speed: config.mockSpeed,
    loop: config.mockLoop,
    log,
  });
} else {
  liveClient = new LiveClientService({
    port: config.liveClientPort,
    log,
    resolveChampion: () => pipeline.championResolver(),
    handlers: {
      onStatus: (s) => state.setConnection('liveApi', s),
      onSnapshot: (snap) => pipeline.push(snap),
      onReset: () => pipeline.reset(),
    },
  });
  lcu = new LcuService({
    lockfilePath: config.lockfilePath,
    log,
    handlers: {
      onStatus: (s) => state.setConnection('lcu', s),
      onPhase: (p) => {
        state.setPhase(p);
        liveClient?.setActive(p === 'InProgress' || p === 'Reconnect');
      },
      onSummoner: (s) => state.setSummoner(s),
      onChampSelect: (c) => state.setChampSelect(c),
    },
  });
}

// Data Dragon se carga en segundo plano: el server responde desde el arranque.
void ddragon
  .refresh()
  .catch((err) => log.error({ err }, 'Data Dragon: fallo inesperado'))
  .then(() => {
    // SIM: datos de meta sintéticos (los dos perfiles) para ver tarjetas, ranuras y comparación sin recolectar nada.
    if (config.sim && currentPatch() && seedSimMeta(metaStore, currentPatch()))
      log.info('SIM: meta sintética cargada (Samira y Yone, estándar y High elo)');
  })
  .then(() => metaSync.sync()); // `sync` nunca lanza
// Cada 6 horas (y cuando cambia el parche) se vuelve a mirar el manifiesto: es un pedido chico con ETag.
setInterval(() => void metaSync.sync(), 6 * 3600_000).unref();
// Limpieza de lo vencido en la caché de Riot (nunca guarda partidas ni timelines).
safe('Caché de Riot', () => void metaStore.purgeCache());

try {
  await app.listen({ port: config.port, host: config.host });
} catch (err) {
  const busy = (err as NodeJS.ErrnoException)?.code === 'EADDRINUSE';
  log.error(
    { err },
    busy
      ? `El puerto ${config.port} está ocupado por otro programa: no pude iniciar el server local`
      : 'No se pudo iniciar el server',
  );
  process.exit(busy ? 3 : 1);
}

// Red local (celular como segundo monitor): se abre solo si el usuario lo activó (apagado por defecto) y sigue al setting.
const lanServer = (lanRef.server = new LanServer({
  app,
  token: lanToken,
  webDir: process.env.NAHIZU_WEB_DIR
    ? process.env.NAHIZU_WEB_DIR
    : path.join(findRepoRoot(), 'apps/web/out'),
  port: config.port,
  log,
}));
const applyLan = () => {
  const s = settings.get();
  void lanServer.sync(s.lanAccess, s.lanIp);
};
applyLan();
settings.onChange(applyLan);

lcu?.start();
mock?.start();
sim?.start();

// Cierre limpio: se frena todo, se cierra la base y se sale con código 0 (una caída real sale con otro código y se ve distinto en el log).
let closing = false;
const shutdown = (): void => {
  if (closing) return;
  closing = true;
  log.info('Cierre limpio pedido');
  const force = setTimeout(() => process.exit(0), 5000);
  force.unref();
  void Promise.all([
    lcu?.stop(),
    liveClient?.stop(),
    mock?.stop(),
    sim?.stop(),
    riot?.client.stop(),
    monitor?.stop(),
    lanServer.stop(),
    app.close(),
  ])
    .catch(() => {})
    .then(() => {
      advisor?.stop();
      db.close();
      process.exit(0);
    });
};
for (const sig of ['SIGINT', 'SIGTERM'] as const) process.on(sig, shutdown);
shutdownRef.fn = shutdown;
