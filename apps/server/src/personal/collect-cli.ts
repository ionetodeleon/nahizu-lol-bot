/**
 * `RIOT_ID="Nombre#TAG" pnpm me:collect [cantidad]` — baja TUS partidas ranked (solo/duo y flex) para la build personal («Para vos»).
 * Es incremental: se puede correr cuando quieras y se corta al llegar a lo que ya tenés. La app también lo hace sola al terminar cada partida.
 * Variables (.env): RIOT_API_KEY (obligatoria), RIOT_ID (tu Riot ID), RIOT_PLATFORM (la2 por defecto), ME_MATCHES (200 por defecto).
 */
import { PERSONAL, splitRiotId } from '@lolcoach/shared';
import { loadConfig } from '../config';
import { createLogger } from '../logger';
import { openMetaRuntime } from '../meta/runtime';
import { SqliteCache } from '../riot/cache';
import { RiotClient } from '../riot/client';
import { RiotApi } from '../riot/endpoints';
import { PersonalService } from './service';

const out = (s = '') => process.stdout.write(`${s}\n`);
const config = loadConfig();
const riotId = process.env.RIOT_ID ? splitRiotId(process.env.RIOT_ID) : null;
if (!config.riotApiKey || !riotId) {
  out('Faltan RIOT_API_KEY y RIOT_ID ("Nombre#TAG") en el .env.');
  process.exit(1);
}
const limit = Number(process.argv[2]) || config.personalMatches || PERSONAL.defaultMatches;

const rt = await openMetaRuntime(config);
const log = createLogger({ logLevel: config.logLevel });
const client = new RiotClient({
  apiKey: config.riotApiKey,
  limits: config.riotLimits,
  cache: new SqliteCache(rt.db),
  log,
});
const api = new RiotApi(client);
const account = await api.account(config.riotPlatform, riotId.gameName, riotId.tagLine);
if (!account) {
  out(`No encuentro la cuenta ${process.env.RIOT_ID} en ${config.riotPlatform}.`);
  process.exit(1);
}
const svc = new PersonalService({
  store: rt.store,
  api: () => api,
  items: () => rt.items,
  champions: () => rt.championsMap,
  profile: () => 'standard',
  currentPatch: () => rt.patch,
  log,
});
out(`Bajando hasta ${limit} partidas de ${process.env.RIOT_ID}…`);
const r = await svc.collect(config.riotPlatform, account.puuid, limit);
out(
  `Listo: ${r.added} nuevas, ${r.already} ya estaban, ${r.skipped} descartadas. Total guardadas: ${svc.total()}.`,
);
for (const c of svc.champions().slice(0, 8))
  out(
    `  ${rt.championsMap.get(c.championId)?.name ?? c.championId} · ${c.role}: ${c.games} partidas, ${Math.round((100 * c.wins) / c.games)} % de victorias`,
  );
await client.stop?.();
process.exit(0);
