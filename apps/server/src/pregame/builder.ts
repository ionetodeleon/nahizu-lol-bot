import {
  ARCHETYPES,
  appName,
  arrangeSpells,
  archetypeOf,
  parseRunePageKey,
  parseSkillLetters,
  patchLabel,
  repairRunePage,
  simulateBuild,
  toRunePage,
  validateRunePage,
  type ChampSelectState,
  type Champion,
  type ItemIndex,
  type LivePlayer,
  type LiveSnapshot,
  type MetaInfo,
  type PreGameRecommendation,
  type RunePage,
  type RuneTree,
  PROFILE_NAME,
  type MetaProfile,
  type PersonalBadge,
  MODE_ROLE,
  gameModeForQueue,
  profileForLiveMode,
} from '@lolcoach/shared';
import type { MetaService } from '../meta/provider';
import type { MetaStore } from '../meta/store';
import { count } from '@lolcoach/shared';

export interface PreGameData {
  champions: readonly Champion[];
  items: ItemIndex;
  runes: readonly RuneTree[];
}

export interface RuneCandidate {
  key: string;
  page: RunePage;
  games: number;
  winrate: number;
}

export interface PreGameDeps {
  store: MetaStore;
  meta: MetaService;
  patch: () => string;
  /** «Para vos» (build personal): insignias del campeón y rol; sin esto no se muestra nada. */
  personalBadges?: (championId: number, role: string, championName: string) => PersonalBadge[];
}

const FLASH = 4;
const SMITE = 11;
const IGNITE = 14;
/** Marca (bola de nieve): en ARAM es el hechizo clásico junto a Destello. */
const SNOWBALL = 32;

const LETTERS = new Set(['Q', 'W', 'E', 'R']);

export interface PreGameInput {
  cs: ChampSelectState;
  flashKey: 'D' | 'F';
  data: PreGameData;
  deps: PreGameDeps;
  /** Índice (dentro de `candidates`) elegido por el LLM; por defecto la mejor por Wilson. */
  runeIndex?: number | undefined;
  /** Motivo escrito por el LLM (si eligió él). */
  llmReason?: string | undefined;
}

/** Páginas de runas completas de la meta (válidas contra Data Dragon), mejores primero. */
export function runeCandidates(
  deps: PreGameDeps,
  g: { patch: string; championId: number; role: string; profile?: MetaProfile },
  champion: Champion | undefined,
  data: PreGameData,
): { candidates: RuneCandidate[]; lowSample: boolean; invalid: string[] } {
  let stats = deps.store.topRunePages(g, 5);
  let lowSample = false;
  if (stats.length === 0) {
    // Las páginas completas se repiten poco: sin ninguna con la muestra mínima, se usan las más jugadas con una muestra baja (y se avisa).
    const total = deps.store.total(g).games;
    stats = deps.store
      .stats(g, 'rune_page', { limit: 5 })
      .filter((s) => s.games >= Math.max(3, Math.ceil(0.1 * total)))
      .sort((a, b) => b.games - a.games || b.wilson - a.wilson);
    lowSample = stats.length > 0;
  }
  const invalid: string[] = [];
  const candidates: RuneCandidate[] = [];
  for (const s of stats) {
    const parsed = parseRunePageKey(s.key);
    const page = parsed && toRunePage(parsed, appName(champion?.name ?? ''));
    if (!page) {
      invalid.push(`página ilegible (${s.key})`);
      continue;
    }
    const problems = validateRunePage(page, data.runes);
    if (problems.length > 0) {
      invalid.push(...problems);
      continue;
    }
    candidates.push({ key: s.key, page, games: s.games, winrate: s.winrate });
  }
  return { candidates, lowSample, invalid };
}

/** Recomendación de champ select: runas, hechizos, iniciales, orden de habilidades y la build completa como item set. */
export function buildPreGame(
  input: PreGameInput,
): { rec: PreGameRecommendation; candidates: RuneCandidate[] } | null {
  const { cs, data, deps } = input;
  const championId = cs.myChampionId;
  if (!championId) return null;
  const champion = data.champions.find((c) => c.key === championId);
  if (!champion) return null;
  const position = cs.myPosition || '';
  const wanted = deps.meta.requested();
  // Modo de la partida (por la cola): ARAM/Caos/URF usan su meta (rol `ALL`); si no hay muestra de este campeón, la de la Grieta con aviso.
  const gameMode = gameModeForQueue(cs.queueId);
  const sel = deps.meta.selectFor(championId, position, gameMode);
  const role = sel?.role ?? (position ? position.toUpperCase() : '');
  const picked = sel?.picked ?? null;
  const modeProfile = profileForLiveMode(gameMode);
  const resolved = picked?.resolved ?? null;
  const notes: string[] = [];
  const g =
    resolved && picked
      ? {
          patch: resolved.patch,
          alsoPatch: resolved.alsoPatch,
          championId,
          role,
          profile: picked.profile,
        }
      : null;
  const metaInfo: MetaInfo | null =
    resolved && picked
      ? {
          patch: resolved.patch,
          games: resolved.games,
          fallback: resolved.fallback,
          currentPatch: resolved.currentPatch,
          currentGames: resolved.currentGames,
          alsoPatch: resolved.alsoPatch ?? null,
          ...deps.meta.profileInfo(
            championId,
            role,
            picked.profile,
            picked.fallback,
            sel?.notice ?? null,
          ),
        }
      : null;
  if (sel?.notice) notes.push(sel.notice);
  if (picked?.fallback)
    notes.push(
      `Todavía no hay muestra de «${PROFILE_NAME[wanted]}» para este campeón y rol: te muestro «${PROFILE_NAME[picked.profile]}» como respaldo.`,
    );
  if (resolved?.fallback)
    notes.push(
      resolved.alsoPatch
        ? `Todavía hay pocos datos del parche ${patchLabel(resolved.currentPatch)}: sumo el ${patchLabel(resolved.patch)} y el ${patchLabel(resolved.alsoPatch)} (${count(resolved.games, 'partida', 'partidas')}).`
        : `Todavía hay pocos datos del parche ${patchLabel(resolved.currentPatch)}: uso el ${patchLabel(resolved.patch)} (${count(resolved.games, 'partida', 'partidas')}).`,
    );

  // ── Runas
  const name = appName(champion.name);
  const found = g ? runeCandidates(deps, g, champion, data) : null;
  const candidates = (found?.candidates ?? []).map((c) => ({
    ...c,
    page: { ...c.page, name },
  }));
  const idx =
    input.runeIndex !== undefined && input.runeIndex >= 0 && input.runeIndex < candidates.length
      ? input.runeIndex
      : 0;
  const chosen = candidates[idx];
  const repaired = repairRunePage(chosen?.page ?? null, champion, data.runes, name);
  if (!repaired) return null; // sin datos de runas de Data Dragon no hay página posible
  if (found?.lowSample)
    notes.push(
      'Muestra baja para las runas: es la página más jugada, no una con muestra confiable.',
    );
  if (found && found.invalid.length > 0 && !chosen)
    notes.push(
      `Las páginas de la meta no eran válidas (${found.invalid[0]}): uso la página por defecto.`,
    );
  const runeSource: PreGameRecommendation['runeSource'] = {
    kind: chosen ? 'meta' : 'default',
    games: chosen?.games ?? 0,
    winrate: chosen ? Math.round(chosen.winrate * 1000) / 1000 : null,
    repaired: repaired.repaired,
    problems: repaired.problems,
    candidates: candidates.length,
  };

  // ── Hechizos
  const spellStat = g
    ? deps.store.stats(g, 'spells', { limit: 1, onlyReliable: true })[0]
    : undefined;
  const parsedPair = spellStat?.key.split(',').map(Number);
  const pair: [number, number] =
    parsedPair?.length === 2 && parsedPair.every((n) => Number.isInteger(n) && n > 0)
      ? [parsedPair[0]!, parsedPair[1]!]
      : [FLASH, modeProfile ? SNOWBALL : role === 'JUNGLE' ? SMITE : IGNITE];
  const spells = arrangeSpells(pair, input.flashKey);

  // ── Iniciales y habilidades
  const archetype = archetypeOf(champion);
  const tpl = ARCHETYPES.archetypes[archetype];
  const startMode = g ? deps.store.startMode(g) : undefined;
  const startingItemIds = startMode?.reliable ? startMode.ids : (tpl?.iniciales ?? []);
  const skillStat = g
    ? deps.store.stats(g, 'skill_order', { limit: 1, onlyReliable: true })[0]
    : undefined;
  const skillOrder = (skillStat?.key.split('>') ?? []).filter((x): x is 'Q' | 'W' | 'E' | 'R' =>
    LETTERS.has(x),
  );

  // ── Build completa (item set): misma estructura que en partida, contra los enemigos que ya se ven
  const enemies = cs.theirTeam.filter((p) => p.championId > 0);
  const toPlayer = (
    champId: number,
    team: 'ORDER' | 'CHAOS',
    active: boolean,
    pos: string,
  ): LivePlayer => {
    const c = data.champions.find((x) => x.key === champId);
    return {
      name: `${active ? 'me' : 'e'}${champId}`,
      championId: champId,
      championName: c?.id ?? String(champId),
      team,
      level: 1,
      position: pos,
      kills: 0,
      deaths: 0,
      assists: 0,
      creepScore: 0,
      isDead: false,
      items: [],
      spells: ['', ''],
      isBot: false,
      isActive: active,
    };
  };
  const snapshot: LiveSnapshot = {
    gameTime: 0,
    gameMode,
    mapNumber: modeProfile === 'aram' || modeProfile === 'mayhem' ? 12 : 11,
    activePlayer: {
      name: `me${championId}`,
      level: 1,
      currentGold: 500,
      runeIds: [],
      stats: {},
      abilityRanks: {},
    },
    players: [
      toPlayer(championId, 'ORDER', true, position),
      ...enemies.map((e) => toPlayer(e.championId, 'CHAOS', false, '')),
    ],
    events: [],
  };
  const championsMap = new Map(data.champions.map((c) => [c.key, c]));
  const metaProvider = deps.meta.forChampion(championId, position, gameMode)?.provider;
  const { steps } = simulateBuild(
    { snapshot, items: data.items, champions: championsMap, meta: metaProvider },
    { steps: 9 },
  );
  const idsOf = (stage: string) =>
    steps.filter((s) => s.stage === stage).flatMap((s) => s.items.map((i) => i.id));
  const bootsStep = steps.find((s) => s.stage === 'boots');
  const bootsName =
    bootsStep?.source === 'high_elo'
      ? 'Botas (muestra chica · del perfil High elo)'
      : bootsStep?.preliminary
        ? 'Botas (muestra chica)'
        : 'Botas';
  const blocks = [
    { name: 'Iniciales', itemIds: startingItemIds },
    { name: 'Core', itemIds: idsOf('core') },
    { name: bootsName, itemIds: idsOf('boots') },
    { name: 'Situacionales', itemIds: idsOf('situational') },
  ].filter((b) => b.itemIds.length > 0);

  const opponent = cs.laneOpponents?.[0]?.championId ?? cs.laneOpponentChampionId ?? null;
  const reason = chosen
    ? (input.llmReason ??
      `Página más ganadora del parche ${resolved ? patchLabel(resolved.patch) : ''}: ${Math.round(chosen.winrate * 100)}% de victorias en ${count(chosen.games, 'partida', 'partidas')}.`)
    : metaInfo
      ? 'No hay una página de la meta válida: uso una por defecto para tu clase.'
      : 'Todavía no hay datos de la meta para este campeón: página por defecto para tu clase.';

  const rec: PreGameRecommendation = {
    championId,
    championName: champion.name,
    opponentChampionId: opponent,
    position: position || (role === MODE_ROLE ? '' : role.toLowerCase()),
    runes: repaired.page,
    runeSource,
    summonerSpellIds: pair,
    spells,
    flashKey: input.flashKey,
    startingItemIds,
    skillOrder,
    skillStart: parseSkillLetters(
      (g ? deps.store.stats(g, 'skill_start', { limit: 1, onlyReliable: true })[0]?.key : '') ?? '',
    ),
    itemSet: {
      title:
        modeProfile && picked?.profile === modeProfile
          ? `${name} · ${PROFILE_NAME[modeProfile]}`
          : name,
      blocks,
    },
    reason,
    source: input.llmReason ? 'llm' : 'heuristic',
    meta: metaInfo,
    notes,
    personal:
      role && deps.personalBadges ? deps.personalBadges(championId, role, champion.name) : [],
  };
  return { rec, candidates };
}
