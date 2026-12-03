/**
 * `pnpm meta:collect` — recolector de la meta. Se puede dejar corriendo horas: es reanudable y Ctrl+C guarda y sale.
 *
 * Variables (.env): RIOT_API_KEY (obligatoria), META_PLATFORMS (la2,kr,na1…), META_TIERS, META_CHAMPIONS (Yone,Ahri…), META_MIN_SAMPLE,
 * META_MATCHES_PER_PLAYER, META_MAX_AGE_DAYS.
 */
import { MODE_PROFILES, PROFILE_NAME, TIER_NAME_ES, profileLabel } from '@lolcoach/shared';
import { loadConfig } from '../config';
import { createLogger } from '../logger';
import { SqliteCache } from '../riot/cache';
import { RiotAuthError, RiotClient } from '../riot/client';
import { RiotApi } from '../riot/endpoints';
import { MetaCollector, formatProgress } from './collector';
import { resolveChampions } from './champions';
import { openMetaRuntime } from './runtime';

const out = (s = '') => process.stdout.write(`${s}\n`);
const config = loadConfig();
if (!config.riotApiKey) {
  out('Falta RIOT_API_KEY en el .env (la key personal de https://developer.riotgames.com).');
  process.exit(1);
}

const rt = await openMetaRuntime(config);
const log = createLogger({ logLevel: config.logLevel });
let champions: Set<number> | undefined;
if (config.meta.champions.length > 0) {
  const { keys, unknown } = resolveChampions(config.meta.champions, rt.champions);
  if (unknown.length > 0)
    out(`⚠ No reconozco estos campeones de META_CHAMPIONS: ${unknown.join(', ')}`);
  if (keys.size === 0) {
    out(
      'Ningún campeón de META_CHAMPIONS es válido. Corregilo o dejalo vacío para recolectar todos.',
    );
    process.exit(1);
  }
  champions = keys;
}

const client = new RiotClient({
  apiKey: config.riotApiKey,
  limits: config.riotLimits,
  cache: new SqliteCache(rt.db),
  log,
});
const collectPlatforms = [
  ...new Set([...config.meta.standardPlatforms, ...config.meta.highEloPlatforms]),
];
const collector = new MetaCollector({
  api: new RiotApi(client),
  store: rt.store,
  log,
  platforms: collectPlatforms,
  profiles: {
    standardMinTier: config.meta.standardMinTier,
    standardPlatforms: config.meta.standardPlatforms,
    highEloPlatforms: config.meta.highEloPlatforms,
    highEloShare: config.meta.highEloShare,
  },
  modes: config.meta.modeShares,
  activeQueues: config.meta.activeQueues,
  extraSeeds: config.meta.extraSeeds,
  huntPlayers: config.meta.huntPlayers,
  champions,
  currentPatch: () => rt.patch,
  items: rt.items,
  championsMap: rt.championsMap,
  matchesPerPlayer: config.meta.matchesPerPlayer,
  maxAgeDays: config.meta.maxAgeDays,
});

// Cómo se llama cada perfil para el usuario (la UI lo muestra; también lo lleva el archivo publicado).
rt.store.kvSet('meta_label:standard', profileLabel('standard', config.meta.standardMinTier));
rt.store.kvSet(
  'meta_label:high_elo',
  profileLabel('high_elo', 'MASTER', config.meta.highEloPlatforms),
);

for (const m of MODE_PROFILES) rt.store.kvSet(`meta_label:${m}`, PROFILE_NAME[m]);

out(`Nahizu Sensei — recolector de la meta`);
out(`  Parche vigente : ${rt.patch} (Data Dragon ${rt.ddragonVersion})`);
out(
  `  ${PROFILE_NAME.standard.padEnd(14)} : ${TIER_NAME_ES[config.meta.standardMinTier]}+ en ${config.meta.standardPlatforms.join(', ')}  (${Math.round((1 - config.meta.highEloShare) * 100)}% del esfuerzo)`,
);
out(
  `  ${PROFILE_NAME.high_elo.padEnd(14)} : Maestro+ en ${config.meta.highEloPlatforms.join(', ')}  (${Math.round(config.meta.highEloShare * 100)}% del esfuerzo)`,
);
const modeLine = MODE_PROFILES.map((m) => [m, config.meta.modeShares[m] ?? 0] as const)
  .filter(([, share]) => share > 0)
  .map(([m, share]) => `${PROFILE_NAME[m]} ${Math.round(share * 100)}%`);
if (modeLine.length > 0)
  out(`  Modos          : ${modeLine.join(' · ')} de los jugadores (el resto, la Grieta)`);
out(
  `  Campeones      : ${champions ? [...champions].map((k) => rt.championsMap.get(k)?.name ?? k).join(', ') : 'todos'}`,
);
out(`  Muestra mínima : ${config.meta.minSample} partidas`);
out(
  `  Límite Riot    : 18 req/1 s · 95 req/2 min por región de routing (la2 y na1 comparten americas; kr usa asia)`,
);
out(
  `  Estrategia     : una cola por plataforma en paralelo${champions ? ' · filtro por maestría (top 5): solo se bajan partidas de jugadores que juegan estos campeones, los OTP primero' : ''}`,
);
out('  Ctrl+C para guardar y salir. Se puede volver a correr: continúa donde quedó.\n');

const ctl = new AbortController();
let stopping = false;
process.on('SIGINT', () => {
  if (stopping) process.exit(1);
  stopping = true;
  out('\nCerrando: termino la partida en curso y guardo los agregados…');
  ctl.abort();
});

// `--minutes N` (o META_RUN_MINUTES): corre N minutos y cierra solo (para correrlo programado, p. ej. en GitHub Actions).
const argv = process.argv.slice(2);
const minutesArg = argv.includes('--minutes')
  ? argv[argv.indexOf('--minutes') + 1]
  : process.env.META_RUN_MINUTES;
const runMinutes = Number(minutesArg);
let timer: NodeJS.Timeout | undefined;
if (Number.isFinite(runMinutes) && runMinutes > 0) {
  out(`  Tiempo máximo  : ${runMinutes} min (después guarda y cierra)`);
  timer = setTimeout(() => {
    out(`\nPasaron ${runMinutes} min: cierro y guardo los agregados…`);
    ctl.abort();
  }, runMinutes * 60_000);
}

const runModes = (): string =>
  (['aram', 'mayhem', 'urf', 'arena'] as const)
    .map((m) => {
      const x = collector.stats.modes[m];
      return `${PROFILE_NAME[m]} ${x.matchesUsed} (ids ${x.idsFound}, jug. ${x.ladderPlayers}+${x.seedPlayers})`;
    })
    .join(' · ');

const progress = setInterval(() => {
  const s = collector.stats;
  out(
    `[${new Date().toLocaleTimeString('es-MX')}] jugadores ${s.players} · partidas usadas ${s.matchesUsed} / descartadas ${s.matchesSkipped} · timelines ${s.timelines} · estándar ${s.byProfile.standard} / alto elo ${s.byProfile.high_elo} · pedidos ${client.stats.requests} (429: ${client.stats.rateLimited}) · en cola ${client.pending}`,
  );
  out(`    modos: ${runModes()}`);
}, 30_000);

let exitCode = 0;
try {
  await collector.run(ctl.signal);
} catch (err) {
  if (err instanceof RiotAuthError) out(`\n✗ ${err.message}`);
  else out(`\n✗ ${String(err)}`);
  exitCode = 1;
} finally {
  clearInterval(progress);
  if (timer) clearTimeout(timer);
  rt.store.aggregateAll();
  if (champions)
    out(`Avance de la meta (parche ${rt.patch}): ${formatProgress(collector.progress())}`);
  out(`Por modo (esta corrida): ${runModes()}`);
  rt.store.kvSet(
    'run_modes',
    JSON.stringify({
      at: new Date().toISOString(),
      errors: collector.stats.errors,
      modes: collector.stats.modes,
      lastSeen: collector.modeLastSeen(),
      queuesSeen: JSON.parse(rt.store.kvGet('queues_seen') ?? '{}'),
      extraQueues: JSON.parse(rt.store.kvGet('mode_queues_extra') ?? '{}'),
      huntSkipped: collector.huntSkipped,
    }),
  );
  const sum = rt.store.summary();
  out(
    `\nListo. Partidas en la base: ${sum.used} usadas, ${sum.skipped} descartadas, ${sum.participants} participantes.`,
  );
  await client.stop();
  rt.db.close();
}
process.exit(exitCode);
