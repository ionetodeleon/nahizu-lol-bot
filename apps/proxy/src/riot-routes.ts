import { z } from 'zod';

/**
 * Lista cerrada de lo que el proxy le pide a Riot (solo lo que usa la app). Cada ruta valida los parámetros de ENTRADA y la forma básica de
 * la SALIDA, y dice cuánto se guarda en la caché del proxy. Cualquier otra cosa → 404.
 */
export const PLATFORMS = [
  'br1',
  'eun1',
  'euw1',
  'jp1',
  'kr',
  'la1',
  'la2',
  'na1',
  'oc1',
  'ph2',
  'ru',
  'sg2',
  'th2',
  'tr1',
  'tw2',
  'vn2',
] as const;
export const REGIONS = ['americas', 'asia', 'europe', 'sea'] as const;
const ROUTING: Record<string, string> = {
  br1: 'americas',
  la1: 'americas',
  la2: 'americas',
  na1: 'americas',
  euw1: 'europe',
  eun1: 'europe',
  tr1: 'europe',
  ru: 'europe',
  jp1: 'asia',
  kr: 'asia',
  oc1: 'sea',
  ph2: 'sea',
  sg2: 'sea',
  th2: 'sea',
  tw2: 'sea',
  vn2: 'sea',
};
export const routingOf = (host: string): string => ROUTING[host] ?? host;

const puuid = z.string().regex(/^[\w-]{20,100}$/);
const matchId = z.string().regex(/^[A-Z0-9]{2,6}_\d{5,15}$/);
const riotName = z
  .string()
  .min(1)
  .max(40)
  .regex(/^[^/?#\\]+$/);
// Los tags de Riot pueden llevar letras con tilde, ñ o de otros alfabetos: `\w` solo conoce ASCII y los rechazaba (400 → «no encontré la cuenta»).
const tag = z
  .string()
  .min(2)
  .max(16)
  .regex(/^[\p{L}\p{N}_-]+$/u);
const queue = z.enum(['RANKED_SOLO_5x5', 'RANKED_FLEX_SR']);
const tier = z.enum(['IRON', 'BRONZE', 'SILVER', 'GOLD', 'PLATINUM', 'EMERALD', 'DIAMOND']);
const division = z.enum(['I', 'II', 'III', 'IV']);
const int = z.coerce.number().int().min(0).max(10_000_000_000_000);

const obj = z.object({}).passthrough();
const day = 86_400;

export interface RiotRoute {
  /** Nombre corto (para el log). */
  name: string;
  /** `platform` = host de la región (la2…); `region` = host de routing (americas…). */
  scope: 'platform' | 'region';
  pattern: RegExp;
  /** Valida los segmentos capturados. */
  params: z.ZodType;
  /** Parámetros de query permitidos. */
  query?: z.ZodType;
  /** Forma mínima de lo que contesta Riot. */
  output: z.ZodType;
  ttlSec: number;
}

const idsQuery = z
  .object({
    start: int.optional(),
    count: z.coerce.number().int().min(1).max(100).optional(),
    queue: int.optional(),
    type: z.string().regex(/^\w+$/).optional(),
    startTime: int.optional(),
    endTime: int.optional(),
  })
  .strict();

export const RIOT_ROUTES: RiotRoute[] = [
  {
    name: 'status',
    scope: 'platform',
    pattern: /^\/lol\/status\/v4\/platform-data$/,
    params: z.tuple([]),
    output: z.object({ id: z.string() }).passthrough(),
    ttlSec: 300,
  },
  {
    name: 'account/by-riot-id',
    scope: 'region',
    pattern: /^\/riot\/account\/v1\/accounts\/by-riot-id\/([^/]+)\/([^/]+)$/,
    params: z.tuple([riotName, tag]),
    output: z.object({ puuid: z.string() }).passthrough(),
    ttlSec: day,
  },
  {
    name: 'summoner/by-puuid',
    scope: 'platform',
    pattern: /^\/lol\/summoner\/v4\/summoners\/by-puuid\/([^/]+)$/,
    params: z.tuple([puuid]),
    output: z.object({ profileIconId: z.number() }).passthrough(),
    ttlSec: 3600,
  },
  {
    name: 'league/by-puuid',
    scope: 'platform',
    pattern: /^\/lol\/league\/v4\/entries\/by-puuid\/([^/]+)$/,
    params: z.tuple([puuid]),
    output: z.array(obj),
    ttlSec: 600,
  },
  {
    name: 'league/apex',
    scope: 'platform',
    pattern: /^\/lol\/league\/v4\/(challenger|grandmaster|master)leagues\/by-queue\/([^/]+)$/,
    params: z.tuple([z.enum(['challenger', 'grandmaster', 'master']), queue]),
    output: z.object({ entries: z.array(obj) }).passthrough(),
    ttlSec: 1800,
  },
  {
    name: 'league/entries',
    scope: 'platform',
    pattern: /^\/lol\/league\/v4\/entries\/([^/]+)\/([^/]+)\/([^/]+)$/,
    params: z.tuple([queue, tier, division]),
    query: z.object({ page: z.coerce.number().int().min(1).max(500).optional() }).strict(),
    output: z.array(obj),
    ttlSec: 1800,
  },
  {
    name: 'mastery/top',
    scope: 'platform',
    pattern: /^\/lol\/champion-mastery\/v4\/champion-masteries\/by-puuid\/([^/]+)\/top$/,
    params: z.tuple([puuid]),
    query: z.object({ count: z.coerce.number().int().min(1).max(20).optional() }).strict(),
    output: z.array(obj),
    ttlSec: 3600,
  },
  {
    name: 'mastery/by-champion',
    scope: 'platform',
    pattern:
      /^\/lol\/champion-mastery\/v4\/champion-masteries\/by-puuid\/([^/]+)\/by-champion\/(\d+)$/,
    params: z.tuple([puuid, int]),
    output: obj,
    ttlSec: 3600,
  },
  {
    name: 'match/ids',
    scope: 'region',
    pattern: /^\/lol\/match\/v5\/matches\/by-puuid\/([^/]+)\/ids$/,
    params: z.tuple([puuid]),
    query: idsQuery,
    output: z.array(z.string()),
    ttlSec: 300,
  },
  {
    name: 'match/timeline',
    scope: 'region',
    pattern: /^\/lol\/match\/v5\/matches\/([^/]+)\/timeline$/,
    params: z.tuple([matchId]),
    output: z.object({ info: z.object({ frames: z.array(obj) }).passthrough() }).passthrough(),
    ttlSec: 30 * day, // una partida terminada no cambia
  },
  {
    name: 'match',
    scope: 'region',
    pattern: /^\/lol\/match\/v5\/matches\/([^/]+)$/,
    params: z.tuple([matchId]),
    output: z
      .object({ info: z.object({ participants: z.array(obj) }).passthrough() })
      .passthrough(),
    ttlSec: 30 * day,
  },
  {
    name: 'spectator',
    scope: 'platform',
    pattern: /^\/lol\/spectator\/v5\/active-games\/by-summoner\/([^/]+)$/,
    params: z.tuple([puuid]),
    output: z.object({ participants: z.array(obj) }).passthrough(),
    ttlSec: 15,
  },
];

export interface Resolved {
  route: RiotRoute;
  host: string;
  path: string;
  query: Record<string, string>;
}

/** `null` = no está permitido (404). `{ error }` = está permitido pero los parámetros no valen (400). */
export function resolveRiot(
  host: string,
  path: string,
  search: URLSearchParams,
): Resolved | { error: string } | null {
  for (const route of RIOT_ROUTES) {
    const m = route.pattern.exec(path);
    if (!m) continue;
    const okHost =
      route.scope === 'platform'
        ? (PLATFORMS as readonly string[]).includes(host)
        : (REGIONS as readonly string[]).includes(host);
    if (!okHost) return { error: `El host ${host} no sirve para este pedido.` };
    const segments = m.slice(1).map((s) => decodeURIComponent(s));
    const p = route.params.safeParse(segments);
    if (!p.success) return { error: `Parámetros inválidos (${route.name}).` };
    const q = Object.fromEntries(search.entries());
    if (route.query) {
      const qp = route.query.safeParse(q);
      if (!qp.success) return { error: `Query inválida (${route.name}).` };
    } else if (Object.keys(q).length > 0)
      return { error: `Este pedido no admite query (${route.name}).` };
    return { route, host, path, query: q };
  }
  return null;
}
