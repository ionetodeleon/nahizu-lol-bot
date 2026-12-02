/**
 * `pnpm engine:demo --builds [--champ Samira] [--pos bottom]` — simula la build COMPLETA (iniciales → core → botas → situacionales)
 * contra una composición de daño mágico, una física y una mixta, con los ítems reales del parche. Sirve para revisar a ojo que la
 * estructura sea coherente con la clase del campeón y que solo los situacionales cambien con la composición.
 *
 * `pnpm engine:demo [escenario] [--min N]` — corre el motor determinístico sobre los datos REALES de Data Dragon (caché)
 * y un fixture del modo mock, e imprime el resultado para revisarlo a ojo. No necesita el juego abierto.
 */
import {
  archetypeOf,
  buildAdvice,
  createItemIndex,
  simulateBuild,
  type Champion,
  type LivePlayer,
  type LiveSnapshot,
} from '@lolcoach/shared';
import { loadConfig } from './config';
import { DdragonService } from './ddragon/service';
import { createLogger } from './logger';
import { loadScenario } from './mock/fixture';
import { parseAllGameData } from './liveclient/parse';

const out = (s = '') => process.stdout.write(`${s}\n`);
const args = process.argv.slice(2);
const minIdx = args.indexOf('--min');
const name = args.find((a, i) => !a.startsWith('--') && i !== minIdx + 1) ?? 'yone-mid-vs-ap';

const config = loadConfig();
const service = new DdragonService({
  dataDir: config.dataDir,
  locales: [config.ddragonLocale, 'en_US'],
  log: createLogger({ logLevel: 'warn' }),
});
await service.refresh();
const data = service.get(config.ddragonLocale);
if (!data) {
  out('No hay datos de Data Dragon. Corré primero: pnpm ddragon:sync');
  process.exit(1);
}
if (args.includes('--builds')) {
  const opt = (flag: string, d: string) => args[args.indexOf(flag) + 1] ?? d;
  const mineName = opt('--champ', 'Samira');
  const position = args.includes('--pos') ? opt('--pos', 'bottom') : '';
  const find = (n: string) =>
    data.champions.find(
      (c) => c.id.toLowerCase() === n.toLowerCase() || c.name.toLowerCase() === n.toLowerCase(),
    );
  const mine = find(mineName);
  if (!mine) {
    out(`No encuentro al campeón "${mineName}".`);
    process.exit(1);
  }
  const champIndex = new Map<number, Champion>(data.champions.map((c) => [c.key, c]));
  const itemsIdx = createItemIndex(data.items);
  const comps: Record<string, string[]> = {
    'AP pesada': ['Karma', 'Evelynn', 'Syndra', 'Veigar', 'Lux'],
    'AD pesada': ['Darius', 'Zed', 'Caitlyn', 'Sejuani', 'Alistar'],
    Mixta: ['Darius', 'Zed', 'Syndra', 'Lux', 'Alistar'],
  };
  const pl = (c: Champion, team: 'ORDER' | 'CHAOS', active = false): LivePlayer => ({
    name: `${active ? 'yo' : 'e'}-${c.id}`,
    championId: c.key,
    championName: c.id,
    team,
    level: 9,
    position: active ? position : '',
    kills: 0,
    deaths: 0,
    assists: 0,
    creepScore: 0,
    isDead: false,
    items: [],
    spells: ['', ''],
    isBot: false,
    isActive: active,
  });
  out(
    `Campeón: ${mine.name} · arquetipo ${archetypeOf(mine)} · parche ${service.status().version}`,
  );
  for (const [label, names] of Object.entries(comps)) {
    const foes = names.flatMap((n) => {
      const c = find(n);
      return c ? [pl(c, 'CHAOS')] : [];
    });
    const base: LiveSnapshot = {
      gameTime: 0,
      gameMode: 'CLASSIC',
      mapNumber: 11,
      activePlayer: { name: `yo-${mine.id}`, level: 1, currentGold: 500, runeIds: [], stats: {} },
      players: [pl(mine, 'ORDER', true), ...foes],
      events: [],
    };
    const { steps } = simulateBuild(
      { snapshot: base, items: itemsIdx, champions: champIndex },
      { steps: 10 },
    );
    out();
    out(`── vs ${label} (${names.join(', ')})`);
    steps.forEach((st, i) =>
      out(
        `  ${String(i + 1).padStart(2)}. [${st.stage}${st.coreIndex ? ` ${st.coreIndex}` : ''}] ${st.items.map((it) => it.name).join(' + ')}`,
      ),
    );
  }
  process.exit(0);
}

const scenario = await loadScenario(config.fixturesDir, name);
const frames = scenario.live?.frames ?? [];
if (frames.length === 0) {
  out(`El escenario "${name}" no tiene partida (livegame).`);
  process.exit(1);
}
const minute = minIdx >= 0 ? Number(args[minIdx + 1]) : frames.length - 1;
const frame = frames[Math.min(Math.max(0, minute), frames.length - 1)]!;

const champions = new Map<number, Champion>(data.champions.map((c) => [c.key, c]));
const byId = new Map(data.champions.map((c) => [c.id.toLowerCase(), c.key]));
const snapshot = parseAllGameData(
  frame.allgamedata,
  (internal, display) =>
    byId.get(internal.toLowerCase()) ?? data.champions.find((c) => c.name === display)?.key ?? null,
);
if (!snapshot) {
  out('Frame inválido.');
  process.exit(1);
}
const items = createItemIndex(data.items);
const nameOf = (id: number) => items.get(id)?.name ?? `#${id}`;
const advice = buildAdvice({ snapshot, items, champions, topN: 8 });

out(
  `Escenario: ${name} · minuto ${Math.round(snapshot.gameTime / 60)} · oro ${Math.round(snapshot.activePlayer.currentGold)} · parche ${service.status().version}`,
);
out(`Rol del campeón: ${advice.role}`);
if (!advice.supported) {
  out(advice.unsupportedReason ?? 'sin recomendación');
  process.exit(0);
}
const t = advice.threat;
out(
  `Daño: ${Math.round(t.damage.ad * 100)}% físico · ${Math.round(t.damage.ap * 100)}% mágico · ${Math.round(t.damage.true * 100)}% verdadero`,
);
out(
  `Rasgos: ${t.tags.join(', ') || '-'} | curación ${t.healing} · escudos ${t.shields} · control ${t.hardCc} · armadura ${t.armor} · RM ${t.magicResist}`,
);
out(
  `Amenaza principal: ${t.mainThreat} · rival de línea: ${t.laneOpponent ?? '?'} · tanques: ${t.tanks.join(', ') || '-'}`,
);
for (const e of t.enemies) out(`  - ${e.championName} (${e.damageType}) ${e.labels.join(', ')}`);
out();
out('Candidatos (legendarios):');
for (const c of advice.candidates)
  out(
    `  ${String(c.score).padStart(3)}  ${c.item.name}  [${c.reasons.map((r) => `${r.code}${r.value > 0 ? '+' : ''}${r.value}`).join(' ')}]`,
  );
out('Botas:');
for (const c of advice.boots)
  out(
    `  ${String(c.score).padStart(3)}  ${c.item.name}  [${c.reasons.map((r) => `${r.code}${r.value > 0 ? '+' : ''}${r.value}`).join(' ')}]`,
  );
out();
out(`PRÓXIMO: ${advice.next?.item.name ?? '-'}  (confianza ${advice.confidence})`);
out(`Motivo: ${advice.reason}`);
if (advice.plan) {
  out(
    `Costo para completarlo: ${advice.plan.completionCost} · te faltan ${advice.plan.goldMissing} · comprá ahora: ${advice.plan.buyNow.map((i) => i.name).join(' + ') || '(nada todavía)'} · sobran ${advice.plan.leftover}${advice.plan.inventoryFull ? ' · INVENTARIO LLENO' : ''}`,
  );
}
out(`Ruta: ${advice.path.map((i) => nameOf(i.id)).join(' → ')}`);
