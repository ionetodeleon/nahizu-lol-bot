import {
  SR_PROFILES,
  PROFILE_NAME,
  MODE_ROLE,
  NO_MODE_DATA_NOTICE,
  modeAdvice,
  type MetaInfo,
  type MetaProfile,
  type MetaItemStat,
  type MetaProgress,
  type MetaProvider,
  type MetaQuery,
} from '@lolcoach/shared';
import type { MetaStore, ResolvedPatch } from './store';
import type { MetaStat } from './stats';

const TTL_MS = 60_000;

/** Posición de la Live API (`middle`) → rol de Riot (`MIDDLE`). */
export const roleOf = (position: string): string => position.toUpperCase();

interface GroupData {
  resolved: ResolvedPatch;
  profile: MetaProfile;
  championId: number;
  role: string;
  /** Winrate general del campeón/rol (referencia cuando solo hay datos sin condicionar). */
  overall: number;
  base: Map<string, MetaStat>;
  byTag: Map<string, Map<string, MetaStat>>;
  expires: number;
}

/**
 * Enchufa las estadísticas de la meta al motor: para un campeón y rol, resuelve el parche (actual o anterior) y responde, por ítem, su winrate
 * condicionado por la composición enemiga (si hay muestra) o su winrate general. Precarga y cachea por grupo para no consultar SQLite por ítem.
 */
/** Con menos partidas propias con botas que esto, las botas propias no se usan ni como «muestra chica». */
const MIN_OWN_BOOTS = 5;

export class MetaService {
  private readonly cache = new Map<string, GroupData>();

  constructor(
    private readonly store: MetaStore,
    private readonly currentPatch: () => string,
    private readonly now: () => number = Date.now,
    /** Perfil que eligió el usuario (settings). Se lee en cada consulta: cambiarlo no pide reiniciar. */
    private readonly requestedProfile: () => MetaProfile = () => 'standard',
  ) {}

  /** Perfil elegido por el usuario. */
  requested(): MetaProfile {
    return this.requestedProfile();
  }

  /**
   * Qué perfil usar para este campeón/rol: el elegido; si ese no tiene datos suficientes de este campeón, el otro (y se avisa con `fallback`).
   * Devuelve también el parche resuelto (el actual, o el anterior si todavía hay pocas partidas).
   */
  pick(
    championId: number,
    role: string,
  ): { profile: MetaProfile; resolved: ResolvedPatch; fallback: boolean } | null {
    const want = this.requestedProfile();
    const patch = this.currentPatch();
    const order = [want, ...SR_PROFILES.filter((p) => p !== want)];
    for (const [i, profile] of order.entries()) {
      const resolved = this.store.resolvePatch(championId, role, patch, profile);
      if (resolved) return { profile, resolved, fallback: i > 0 };
    }
    return null;
  }

  /** Cómo se llama el perfil para el usuario ("Builds (estándar) · Esmeralda+"): lo guarda quien recolecta o lo trae el archivo descargado. */
  labelOf(profile: MetaProfile): string {
    return (this.store.kvGet(`meta_label:${profile}`) || PROFILE_NAME[profile]).replace(
      /^Alto elo/,
      'High elo',
    ); // etiquetas viejas guardadas
  }

  /** Datos de perfil para `MetaInfo`: cuál se usó, si fue por falta de datos, y cómo está el otro (para el cartel "estándar vs Corea"). */
  profileInfo(
    championId: number,
    role: string,
    profile: MetaProfile,
    fallback: boolean,
    notice: string | null = null,
  ): Pick<
    MetaInfo,
    | 'profile'
    | 'profileName'
    | 'profileLabel'
    | 'profileFallback'
    | 'others'
    | 'mode'
    | 'modeNotice'
  > {
    const patch = this.currentPatch();
    const isMode = !(SR_PROFILES as readonly string[]).includes(profile);
    const mine = this.store.coreSlots({ patch, championId, role, profile });
    const others: MetaInfo['others'] = [];
    for (const other of isMode ? [] : SR_PROFILES) {
      if (other === profile) continue;
      const r = this.store.resolvePatch(championId, role, patch, other);
      if (!r) continue;
      const theirs = this.store.coreSlots({
        patch: r.patch,
        alsoPatch: r.alsoPatch,
        championId,
        role,
        profile: other,
      });
      const a = (mine?.ids ?? []).join(',');
      const b = (theirs?.ids ?? []).join(',');
      others.push({
        profile: other,
        name: PROFILE_NAME[other],
        games: r.games,
        coreDiffers: !!theirs && !!mine && a !== b,
        coreIds: theirs?.ids ?? [],
      });
    }
    return {
      profile,
      profileName: PROFILE_NAME[profile],
      profileLabel: this.labelOf(profile),
      profileFallback: fallback,
      mode: profile,
      modeNotice: notice,
      others,
    };
  }

  private load(championId: number, role: string, profile: MetaProfile): GroupData | null {
    const currentPatch = this.currentPatch();
    const key = `${currentPatch}|${profile}|${championId}|${role}`;
    const hit = this.cache.get(key);
    if (hit && hit.expires > this.now()) return hit;
    const resolved = this.store.resolvePatch(championId, role, currentPatch, profile);
    if (!resolved) {
      this.cache.delete(key);
      return null;
    }
    const g = {
      patch: resolved.patch,
      alsoPatch: resolved.alsoPatch,
      championId,
      role,
      profile,
    };
    const total = this.store.total(g);
    const index = (ctx: string) =>
      new Map(this.store.stats(g, 'item', { ctx }).map((s) => [s.key, s]));
    const data: GroupData = {
      resolved,
      profile,
      championId,
      role,
      overall: total.games > 0 ? total.wins / total.games : 0.5,
      base: index(''),
      byTag: new Map(),
      expires: this.now() + TTL_MS,
    };
    this.cache.set(key, data);
    return data;
  }

  private tagStats(d: GroupData, tag: string): Map<string, MetaStat> {
    let m = d.byTag.get(tag);
    if (!m) {
      m = new Map(
        this.store
          .stats(
            {
              patch: d.resolved.patch,
              alsoPatch: d.resolved.alsoPatch,
              championId: d.championId,
              role: d.role,
              profile: d.profile,
            },
            'item',
            {
              ctx: tag,
            },
          )
          .map((s) => [s.key, s]),
      );
      d.byTag.set(tag, m);
    }
    return m;
  }

  /** Rol a usar: el de la posición si se conoce; si no (custom, bots), el rol más jugado del campeón en el parche actual. */
  private roleFor(championId: number, position: string): string | null {
    if (position) return roleOf(position);
    const patch = this.currentPatch();
    return (
      this.store.mostPlayedRole(championId, patch, this.requestedProfile()) ??
      SR_PROFILES.map((p) => this.store.mostPlayedRole(championId, patch, p)).find(Boolean) ??
      null
    );
  }

  /**
   * Qué grupo usar según el modo: en ARAM / Caos / URF, la meta del modo (rol `ALL`); si no hay muestra de este campeón, la de la Grieta con el aviso
   * "Build de la Grieta (no hay datos de este modo)". Arena y la herramienta de práctica usan la de la Grieta (Arena con su propio aviso).
   */
  selectFor(
    championId: number,
    position: string,
    gameMode: string,
  ): {
    role: string;
    picked: { profile: MetaProfile; resolved: ResolvedPatch; fallback: boolean };
    notice: string | null;
  } | null {
    const { own, notice } = modeAdvice(gameMode);
    if (own) {
      const resolved = this.store.resolvePatch(championId, MODE_ROLE, this.currentPatch(), own);
      if (resolved)
        return {
          role: MODE_ROLE,
          picked: { profile: own, resolved, fallback: false },
          notice: null,
        };
    }
    const role = this.roleFor(championId, position);
    if (!role) return null;
    const picked = this.pick(championId, role);
    if (!picked) return null;
    return { role, picked, notice: own ? NO_MODE_DATA_NOTICE : notice };
  }

  /** Cuántas partidas hay del parche ACTUAL para este campeón/rol contra la muestra mínima (también cuando todavía no alcanza). */
  progressFor(
    championId: number | null,
    position: string,
    gameMode = 'CLASSIC',
  ): MetaProgress | null {
    if (championId === null) return null;
    const patch = this.currentPatch();
    const own = modeAdvice(gameMode).own;
    const modeHas =
      own && this.store.total({ patch, championId, role: MODE_ROLE, profile: own }).games > 0;
    const role = modeHas ? MODE_ROLE : this.roleFor(championId, position);
    if (!role) return { patch, games: 0, minSample: this.store.opts.minSample };
    const profile = modeHas && own ? own : this.requestedProfile();
    return {
      patch,
      games: this.store.total({ patch, championId, role, profile }).games,
      minSample: this.store.opts.minSample,
    };
  }

  /** Proveedor + procedencia para el campeón/posición, o `null` si no hay datos suficientes (la app usa solo la heurística). */
  forChampion(
    championId: number | null,
    position: string,
    gameMode = 'CLASSIC',
  ): { provider: MetaProvider; info: MetaInfo } | null {
    if (championId === null) return null;
    const sel = this.selectFor(championId, position, gameMode);
    if (!sel) return null;
    const { role, picked, notice } = sel;
    const data = this.load(championId, role, picked.profile);
    if (!data) return null;
    const minSample = this.store.opts.minSample;
    const provider: MetaProvider = {
      itemStat: (itemId: number, query: MetaQuery): MetaItemStat | undefined => {
        const base = data.base.get(String(itemId));
        if (!base) return undefined;
        // Mejor evidencia: el rasgo enemigo actual con más partidas de este ítem y muestra suficiente.
        let best: MetaStat | undefined;
        for (const tag of query.tags) {
          const s = this.tagStats(data, tag).get(String(itemId));
          if (s && s.games >= minSample && (!best || s.games > best.games)) best = s;
        }
        if (best)
          return {
            winrate: best.winrate,
            games: best.games,
            reliable: true,
            baseWinrate: base.winrate,
          };
        if (base.games >= minSample)
          return {
            winrate: base.winrate,
            games: base.games,
            reliable: true,
            baseWinrate: data.overall,
          };
        return { winrate: base.winrate, games: base.games, reliable: false };
      },
    };
    const g = {
      patch: data.resolved.patch,
      alsoPatch: data.resolved.alsoPatch,
      championId: data.championId,
      role: data.role,
      profile: data.profile,
    };
    // Core y iniciales de la meta, ítem por ítem (ver `coreSlots`); si no alcanza la muestra, la plantilla del arquetipo.
    provider.minSample = minSample;
    provider.coreBuild = () => {
      const core = this.store.coreSlots(g);
      if (!core) return undefined;
      return {
        ids: core.ids,
        games: core.steps[0]!.games,
        winrate: core.steps[0]!.wins / core.steps[0]!.games,
        reliable: core.reliable,
        steps: core.steps.map((x) => ({
          id: x.id,
          games: x.games,
          winrate: x.wins / x.games,
          share: x.share,
        })),
      };
    };
    // Botas: 1) partidas de este campeón con botas detectadas (con ≥ minSample es fiable; con ≥ MIN_OWN_BOOTS se usa como «muestra chica»),
    // 2) el perfil High elo (si la propia no alcanza), 3) la plantilla por clase (la decide el motor).
    provider.bootsDefault = () => {
      const own = this.store
        .stats(g, 'boots', { limit: 1, by: 'games' })
        .filter((x) => Number(x.key) > 0)[0];
      if (own && own.games >= minSample)
        return {
          id: Number(own.key),
          games: own.games,
          winrate: own.winrate,
          reliable: true,
          source: 'own' as const,
        };
      if (data.profile !== 'high_elo') {
        const r = this.store.resolvePatch(
          data.championId,
          data.role,
          this.currentPatch(),
          'high_elo',
        );
        if (r) {
          const hg = {
            patch: r.patch,
            alsoPatch: r.alsoPatch,
            championId: data.championId,
            role: data.role,
            profile: 'high_elo' as const,
          };
          const hi = this.store
            .stats(hg, 'boots', { limit: 1, onlyReliable: true, by: 'games' })
            .filter((x) => Number(x.key) > 0)[0];
          if (hi && !(own && own.games >= MIN_OWN_BOOTS))
            return {
              id: Number(hi.key),
              games: hi.games,
              winrate: hi.winrate,
              reliable: false,
              source: 'high_elo' as const,
            };
        }
      }
      return own && own.games >= MIN_OWN_BOOTS
        ? {
            id: Number(own.key),
            games: own.games,
            winrate: own.winrate,
            reliable: false,
            source: 'own' as const,
          }
        : undefined;
    };
    // Ranuras 4–6 (como MetaSRC): qué ítem se completa en cada una, con su n y winrate (según la composición enemiga si hay muestra).
    provider.slotOptions = (slot, query) => {
      const base = this.store
        .stats(g, 'slot_item', { ctx: '' })
        .filter((x) => x.key.startsWith(`${slot}:`));
      const total = base.reduce((a, x) => a + x.games, 0);
      if (total === 0) return undefined;
      return base
        .filter((x) => x.games >= 3 && x.games / total >= 0.05)
        .map((x) => {
          let best: MetaStat | undefined;
          for (const tag of query.tags) {
            const t = this.store.stats(g, 'slot_item', { ctx: tag }).find((y) => y.key === x.key);
            if (t && t.games >= minSample && (!best || t.games > best.games)) best = t;
          }
          const use = best ?? x;
          return {
            id: Number(x.key.split(':')[1]),
            games: use.games,
            winrate: use.winrate,
            share: x.games / total,
            reliable: use.games >= minSample,
          };
        })
        .sort((a, b) => b.share - a.share);
    };
    // Lo que la meta termina construyendo en este campeón/rol (≥5 % de sus partidas): de ahí salen primero los situacionales.
    provider.situationalPool = () =>
      [...data.base.values()]
        .filter((x) => x.pickrate >= 0.05 && x.games >= 3)
        .map((x) => ({
          id: Number(x.key),
          games: x.games,
          winrate: x.winrate,
          pickrate: x.pickrate,
        }))
        .filter((x) => x.id > 0)
        .sort((a, b) => b.pickrate - a.pickrate);
    provider.startItems = () => {
      const m = this.store.startMode(g);
      return m?.reliable ? m.ids : undefined;
    };
    provider.skillPlan = () => {
      const order = this.store.stats(g, 'skill_order', { limit: 1, onlyReliable: true })[0];
      const start = this.store.stats(g, 'skill_start', { limit: 1, onlyReliable: true })[0];
      return order ? { order: order.key, start: start?.key ?? '', games: order.games } : undefined;
    };
    const { patch, alsoPatch, games, fallback, currentPatch, currentGames } = data.resolved;
    return {
      provider,
      info: {
        patch,
        games,
        fallback,
        currentPatch,
        currentGames,
        alsoPatch: alsoPatch ?? null,
        ...this.profileInfo(championId, role, picked.profile, picked.fallback, notice),
      },
    };
  }
}
