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
} as const;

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
  };
}

/** Perfil vacío (sin enemigos conocidos). */
export function emptyThreatProfile(): ThreatProfile {
  return {
    damage: { ad: 0, ap: 0, true: 0 },
    healing: 0,
    shields: 0,
    hardCc: 0,
    armor: 0,
    magicResist: 0,
    burstThreats: [],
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
  const me = snapshot.players.find((p) => p.isActive);
  if (!me) return emptyThreatProfile();
  const reads = snapshot.players.filter((p) => p.team !== me.team).map((p) => readEnemy(p, ctx));
  if (reads.length === 0) return emptyThreatProfile();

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
  const burst = reads.filter((r) => r.isAssassin).map((r) => r.player.championName);
  const critUsers = reads.filter((r) => r.crit >= 1).map((r) => r.player.championName);
  const autoAttackers = reads.filter((r) => r.auto).map((r) => r.player.championName);

  const main = reads.reduce((best, r) => (r.score > best.score ? r : best));
  const lane = me.position ? reads.find((r) => r.player.position === me.position) : undefined;

  const tags: ThreatTag[] = [];
  if (dmg.ad >= THRESHOLDS.dominantDamage) tags.push('ad_heavy');
  else if (dmg.ap >= THRESHOLDS.dominantDamage) tags.push('ap_heavy');
  else if (dmg.ad >= THRESHOLDS.mixedMin && dmg.ap >= THRESHOLDS.mixedMin)
    tags.push('mixed_damage');
  if (healing >= THRESHOLDS.heavyHealing) tags.push('heavy_healing');
  if (shields >= THRESHOLDS.heavyShields) tags.push('heavy_shields');
  if (hardCc >= THRESHOLDS.heavyCc) tags.push('heavy_cc');
  if (tanks.length >= 2 || armor + magicResist >= THRESHOLDS.tankyScore) tags.push('tanky');
  if (burst.length >= 1) tags.push('burst_assassins');
  if (critUsers.length >= THRESHOLDS.critUsers) tags.push('crit_heavy');

  const enemies: EnemyThreat[] = reads.map((r) => {
    const labels: EnemyLabel[] = [];
    if (r === main && reads.length > 1) labels.push('main_threat');
    if (r === lane) labels.push('lane');
    if (r.isTank) labels.push('tank');
    if (r.isAssassin) labels.push('assassin');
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
    };
  });

  return {
    damage: { ad: round2(dmg.ad), ap: round2(dmg.ap), true: round2(dmg.true) },
    healing: round2(healing),
    shields: round2(shields),
    hardCc: round2(hardCc),
    armor: round2(armor),
    magicResist: round2(magicResist),
    burstThreats: burst,
    critUsers,
    autoAttackers,
    mainThreat: main.player.championName,
    laneOpponent: lane?.player.championName ?? null,
    tanks,
    enemies,
    tags,
  };
}
