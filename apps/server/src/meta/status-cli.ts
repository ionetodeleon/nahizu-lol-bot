/** `pnpm meta:status` — qué hay en la base de la meta y qué tan confiable es. */
import { loadConfig } from '../config';
import { resolveChampions } from './champions';
import { openMetaRuntime } from './runtime';

const out = (s = '') => process.stdout.write(`${s}\n`);
const config = loadConfig();
const rt = await openMetaRuntime(config);
const sum = rt.store.summary();
const name = (id: number) => rt.championsMap.get(id)?.name ?? `#${id}`;

out(`Meta — parche vigente ${rt.patch} · muestra mínima ${config.meta.minSample}`);
out(
  `Partidas: ${sum.used} usadas · ${sum.skipped} descartadas · ${sum.participants} participantes · ${sum.players} jugadores de la escalera`,
);
out('\nPor parche:');
for (const p of sum.byPatch) out(`  ${p.patch.padEnd(8)} ${p.matches} partidas`);
if (sum.byPatch.length === 0) out('  (todavía no hay datos: corré pnpm meta:collect)');

out('\nCampeón + rol con más partidas:');
for (const c of sum.topChampions)
  out(
    `  ${c.patch.padEnd(8)} ${name(c.championId).padEnd(14)} ${c.role.padEnd(8)} ${String(c.games).padStart(5)} ${c.games >= config.meta.minSample ? '✓' : '· (muestra insuficiente)'}`,
  );

if (config.meta.champions.length > 0) {
  const { keys, unknown } = resolveChampions(config.meta.champions, rt.champions);
  out('\nCobertura de META_CHAMPIONS:');
  for (const u of unknown) out(`  ⚠ ${u}: nombre no reconocido`);
  for (const k of keys) {
    const rows = ['TOP', 'JUNGLE', 'MIDDLE', 'BOTTOM', 'UTILITY'].flatMap((role) => {
      const r = rt.store.resolvePatch(k, role, rt.patch);
      const games = rt.store.total({ patch: rt.patch, championId: k, role }).games;
      return games > 0 || r ? [{ role, games, r }] : [];
    });
    if (rows.length === 0) out(`  ${name(k)}: sin datos`);
    for (const { role, games, r } of rows)
      out(
        `  ${name(k)} ${role}: ${games} en ${rt.patch}${r ? (r.fallback ? ` → se usaría ${r.patch} (${r.games})` : ' ✓') : ' · insuficiente'}`,
      );
  }
}
rt.db.close();
