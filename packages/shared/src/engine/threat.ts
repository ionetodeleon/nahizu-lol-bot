import type { Champion, Item } from '../ddragon';
import type { LiveSnapshot, LivePlayer } from '../game';
import { normalizeItemId, type ItemIndex } from '../items';
import type { EnemyLabel, EnemyThreat, ThreatProfile, ThreatTag } from '../recommendation';
import {
  CLASS_POWER,
  HARD_CC_CHAMPIONS,
  HEALING_CHAMPIONS,
  SHIELD_CHAMPIONS,
  TRUE_DAMAGE_CHAMPIONS,
} from './kits';

export interface EngineContext {
  champions: ReadonlyMap<number, Champion>;
  items: ItemIndex;
}

export const THRESHOLDS = {
  dominantDamage: 0.6,
  mixedMin: 0.3,
  heavyHealing: 2.5,
  heavyShields: 4,
  heavyCc: 5,
  tankyScore: 5,
  critUsers: 2,
  /** Puntaje de armadura/RM a partir del cual conviene penetración. */
  penetration: 2.5,
  /** Fuerza relativa (1 = el promedio de la partida): por debajo de `threatForm` un asesino casi no pesa; desde `aheadForm` es una amenaza real; hasta `behindForm` está atrasado. */
  threatForm: 0.9,
  aheadForm: 1.2,
  behindForm: 0.75,
} as const;

/** Umbrales del modo. En ARAM los 5 enemigos pelean siempre en una calle: el control y la curación se acumulan más rápido y un asesino pesa menos. */
export type Thresholds = { [K in keyof typeof THRESHOLDS]: number };
export const ARAM_THRESHOLDS: Thresholds = {
  ...THRESHOLDS,
  heavyHealing: 2,
  heavyCc: 4,
  threatForm: 1.0,
  aheadForm: 1.35,
  behindForm: 0.7,
};
export function thresholdsFor(mode: string): Thresholds {
  return mode === 'ARAM' || mode === 'KIWI' ? ARAM_THRESHOLDS : THRESHOLDS;
}

/** (`AttackSpeed` no cuenta: lo traen también ítems de soporte como el Pebetero Ardiente.) */
const AD_TAGS = ['Damage', 'CriticalStrike', 'ArmorPenetration'];
const AP_TAGS = ['SpellDamage', 'MagicPenetration'];
const has = (item: Item, tags: readonly string[]) => item.tags.some((t) => tags.includes(t));

/** Resuelve los ítems de un jugador (ids normalizados; los desconocidos se ignoran). */
export function resolveItems(player: LivePlayer, index: ItemIndex): Item[] {
  const out: Item[] = [];
  for (const it of player.items) {
    const item = index.get(normalizeItemId(it.id));
    if (!item || item.kind === 'trinket' || item.kind === 'consumable') continue;
    for (let i = 0; i < Math.max(1, it.count); i++) out.push(item);
  }
  return out;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

interface EnemyRead {
  player: LivePlayer;
  champion: Champion | undefined;
  items: Item[];
  itemGold: number;
  share: { ad: number; ap: number; true: number };
  power: number;
  heal: number;
  shield: number;
  cc: number;
  armor: number;
  mr: number;
  isTank: boolean;
  isAssassin: boolean;
  crit: number;
  auto: boolean;
  score: number;
  /** Legendarios completos. */
  completed: number;
  /** Fuerza relativa al promedio de la partida (1 = parejo). Escala el peso de este enemigo. */
  strength: number;
}

function readEnemy(p: LivePlayer, ctx: EngineContext): EnemyRead {
  const champion = p.championId !== null ? ctx.champions.get(p.championId) : undefined;
  const items = resolveItems(p, ctx.items);
  const itemGold = items.reduce((a, i) => a + i.goldTotal, 0);
  const key = champion?.id ?? '';

  // Daño físico/mágico: lo que dice el campeón (Data Dragon) mezclado con lo que ya compró.
  const info = champion?.info;
  const priorAd =
    info && info.attack + info.magic > 0 ? info.attack / (info.attack + info.magic) : 0.5;
  let adGold = 0;
  let apGold = 0;
  for (const i of items) {
    const ad = has(i, AD_TAGS);
    const ap = has(i, AP_TAGS);
    if (ad && ap) {
      adGold += i.goldTotal / 2;
      apGold += i.goldTotal / 2;
    } else if (ad) adGold += i.goldTotal;
    else if (ap) apGold += i.goldTotal;
  }
  const dmgGold = adGold + apGold;
  const w = Math.min(1, dmgGold / 3000);
  const itemAd = dmgGold > 0 ? adGold / dmgGold : priorAd;
  const ad = (1 - w) * priorAd + w * itemAd;
  const trueShare = TRUE_DAMAGE_CHAMPIONS[key] ?? 0;

  const classWeight = champion
    ? Math.max(0.2, ...champion.tags.map((t) => CLASS_POWER[t] ?? 0.8))
    : 0.8;
  const power = Math.max(
    0.2,
    classWeight * (1 + itemGold / 3000 + Math.max(0, p.kills - p.deaths) * 0.15),
  );

  const sustainItems = items.filter(
    (i) => i.tags.includes('LifeSteal') || i.tags.includes('SpellVamp'),
  ).length;
  const armor = items
    .filter((i) => i.tags.includes('Armor'))
    .reduce((a, i) => a + i.goldTotal / 1000, 0);
  const mr = items
    .filter((i) => i.tags.includes('SpellBlock'))
    .reduce((a, i) => a + i.goldTotal / 1000, 0);
  const isTank = champion?.tags[0] === 'Tank' || armor + mr >= 2.5;
  const critItems = items.reduce(
    (a, i) => a + (i.tags.includes('CriticalStrike') ? (i.kind === 'legendary' ? 1 : 0.5) : 0),
    0,
  );

  return {
    player: p,
    champion,
    items,
    itemGold,
    share: { ad: (1 - trueShare) * ad, ap: (1 - trueShare) * (1 - ad), true: trueShare },
    power,
    heal: (HEALING_CHAMPIONS[key] ?? 0) + Math.min(0.8, 0.4 * sustainItems),
    shield: SHIELD_CHAMPIONS[key] ?? 0,
    cc: HARD_CC_CHAMPIONS[key] ?? 0,
    armor: armor + (champion?.tags[0] === 'Tank' ? 0.8 : 0),
    mr: mr + (champion?.tags[0] === 'Tank' ? 0.8 : 0),
    isTank,
    isAssassin: champion?.tags.includes('Assassin') ?? false,
    crit: critItems,
    auto:
      (champion?.tags.includes('Marksman') ?? false) ||
      items.some(
        (i) =>
          i.kind === 'legendary' &&
          (i.tags.includes('AttackSpeed') || i.tags.includes('CriticalStrike')),
      ),
    score: p.kills - p.deaths * 0.5 + p.assists * 0.2 + itemGold / 1500,
    completed: items.filter((i) => i.kind === 'legendary').length,
    strength: 1,
  };
}

const kdaNet = (p: LivePlayer) => p.kills - p.deaths + 0.3 * p.assists;
const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);

interface FormBaseline {
  gold: number;
  level: number;
  completed: number;
  kda: number;
}

/** Promedio de la partida (los 10 jugadores): contra esto se mide qué tan adelantado o atrasado está cada enemigo. */
function formBaseline(all: EnemyRead[]): FormBaseline {
  return {
    gold: mean(all.map((r) => r.itemGold)),
    level: mean(all.map((r) => r.player.level)),
    completed: mean(all.map((r) => r.completed)),
    kda: mean(all.map((r) => kdaNet(r.player))),
  };
}

/**
 * Fuerza relativa de un enemigo con lo que se VE de él: oro estimado por sus ítems (con un colchón para el early), nivel, KDA e ítems completados,
 * contra el promedio de la partida. 1 = parejo; un asesino atrasado ronda 0,6 y uno adelantado pasa de 1,3.
 */
export function formStrength(r: EnemyRead, b: FormBaseline): number {
  const goldRatio = (r.itemGold + 1000) / (b.gold + 1000);
  const s =
    1 +
    0.55 * (goldRatio - 1) +
    0.06 * (r.player.level - b.level) +
    0.05 * (kdaNet(r.player) - b.kda) +
    0.05 * (r.completed - b.completed);
  return Math.min(2, Math.max(0.3, s));
}

/** "va 6/3 con 2 ítems": el dato que explica por qué pesa lo que pesa. */
export const formSummary = (p: LivePlayer, completed: number): string =>
  `va ${p.kills}/${p.deaths}/${p.assists} con ${completed} ${completed === 1 ? 'ítem' : 'ítems'}`;

/** Perfil vacío (sin enemigos conocidos). */
export function emptyThreatProfile(): ThreatProfile {
  return {
    mode: 'CLASSIC',
    damage: { ad: 0, ap: 0, true: 0 },
    healing: 0,
    shields: 0,
    hardCc: 0,
    armor: 0,
    magicResist: 0,
    burstThreats: [],
    burstWeight: 0,
    burstDetails: [],
    critUsers: [],
    autoAttackers: [],
    mainThreat: null,
    laneOpponent: null,
    tanks: [],
    enemies: [],
    tags: [],
  };
}

/**
 * Estima la amenaza del equipo enemigo a partir de campeones (Data Dragon), ítems comprados y KDA.
 * Es una estimación: los números son puntajes relativos, no valores exactos del juego.
 */
export function computeThreatProfile(snapshot: LiveSnapshot, ctx: EngineContext): ThreatProfile {
  const TH = thresholdsFor(snapshot.gameMode);
  const me = snapshot.players.find((p) => p.isActive);
  if (!me) return emptyThreatProfile();
  const allReads = snapshot.players.map((p) => readEnemy(p, ctx));
  const reads = allReads.filter((r) => r.player.team !== me.team);
  if (reads.length === 0) return emptyThreatProfile();
  // El peso de cada enemigo escala con su estado real: un asesino atrasado pesa poco y uno adelantado mucho.
  const baseline = formBaseline(allReads);
  for (const r of reads) {
    r.strength = formStrength(r, baseline);
    r.power *= r.strength;
    const w = Math.min(1.2, Math.max(0.7, 0.5 + 0.5 * r.strength)); // media sensibilidad: curación/escudos/control no se apagan por estar apenas atrasado
    r.heal *= w;
    r.shield *= w;
    r.cc *= w;
  }

  const totalPower = reads.reduce((a, r) => a + r.power, 0);
  const dmg = { ad: 0, ap: 0, true: 0 };
  for (const r of reads) {
    dmg.ad += (r.power * r.share.ad) / totalPower;
    dmg.ap += (r.power * r.share.ap) / totalPower;
    dmg.true += (r.power * r.share.true) / totalPower;
  }

  const sum = (f: (r: EnemyRead) => number) => reads.reduce((a, r) => a + f(r), 0);
  const healing = sum((r) => r.heal);
  const shields = sum((r) => r.shield);
  const hardCc = sum((r) => r.cc);
  const armor = sum((r) => r.armor);
  const magicResist = sum((r) => r.mr);
  const tanks = reads.filter((r) => r.isTank).map((r) => r.player.championName);
  const burstReads = reads.filter((r) => r.isAssassin && r.strength >= TH.threatForm);
  const burst = burstReads.map((r) => r.player.championName);
  const burstWeight = round2(burstReads.reduce((a, r) => a + Math.min(1.5, r.strength), 0));
  const burstDetails = burstReads.map((r) => ({
    championName: r.player.championName,
    kills: r.player.kills,
    deaths: r.player.deaths,
    assists: r.player.assists,
    completedItems: r.completed,
    strength: round2(r.strength),
  }));
  const critUsers = reads.filter((r) => r.crit >= 1).map((r) => r.player.championName);
  const autoAttackers = reads.filter((r) => r.auto).map((r) => r.player.championName);

  const main = reads.reduce((best, r) => (r.score > best.score ? r : best));
  const lane = me.position ? reads.find((r) => r.player.position === me.position) : undefined;

  const tags: ThreatTag[] = [];
  if (dmg.ad >= TH.dominantDamage) tags.push('ad_heavy');
  else if (dmg.ap >= TH.dominantDamage) tags.push('ap_heavy');
  else if (dmg.ad >= TH.mixedMin && dmg.ap >= TH.mixedMin) tags.push('mixed_damage');
  if (healing >= TH.heavyHealing) tags.push('heavy_healing');
  if (shields >= TH.heavyShields) tags.push('heavy_shields');
  if (hardCc >= TH.heavyCc) tags.push('heavy_cc');
  if (tanks.length >= 2 || armor + magicResist >= TH.tankyScore) tags.push('tanky');
  if (burst.length >= 1) tags.push('burst_assassins');
  if (critUsers.length >= TH.critUsers) tags.push('crit_heavy');

  const enemies: EnemyThreat[] = reads.map((r) => {
    const labels: EnemyLabel[] = [];
    if (r === main && reads.length > 1 && r.strength >= TH.aheadForm) labels.push('main_threat');
    if (r.strength <= TH.behindForm) labels.push('behind');
    if (r === lane) labels.push('lane');
    if (r.isTank) labels.push('tank');
    if (r.isAssassin && r.strength >= TH.threatForm) labels.push('assassin');
    if (r.crit >= 1) labels.push('crit');
    if (r.heal >= 1.5) labels.push('healer');
    if (r.cc >= 1.5) labels.push('cc');
    if (r.shield >= 1.5) labels.push('shielder');
    const ad = r.share.ad / Math.max(0.001, r.share.ad + r.share.ap);
    return {
      name: r.player.name,
      championName: r.player.championName,
      championId: r.player.championId,
      damageType: ad >= 0.65 ? 'ad' : ad <= 0.35 ? 'ap' : 'mixed',
      labels,
      kills: r.player.kills,
      deaths: r.player.deaths,
      assists: r.player.assists,
      strength: round2(r.strength),
      completedItems: r.completed,
      summary: formSummary(r.player, r.completed),
    };
  });

  return {
    mode: snapshot.gameMode || 'CLASSIC',
    damage: { ad: round2(dmg.ad), ap: round2(dmg.ap), true: round2(dmg.true) },
    healing: round2(healing),
    shields: round2(shields),
    hardCc: round2(hardCc),
    armor: round2(armor),
    magicResist: round2(magicResist),
    burstThreats: burst,
    burstWeight,
    burstDetails,
    critUsers,
    autoAttackers,
    // Solo hay "amenaza principal" si alguien está realmente adelantado.
    mainThreat: main.strength >= TH.aheadForm ? main.player.championName : null,
    laneOpponent: lane?.player.championName ?? null,
    tanks,
    enemies,
    tags,
  };
}
