/**
 * `pnpm sim:check [escenario]` — corre los escenarios de `fixtures/scenarios` por el pipeline real y verifica lo esperado.
 * Con `-v` imprime, cuadro por cuadro, qué recomienda y por qué. Sale con código 1 si algún escenario falla.
 */
import fs from 'node:fs';
import path from 'node:path';
import { loadConfig } from '../config';
import { evaluate, flipFlops, runScenario } from './check';
import { loadSnapshot, simMeta } from './offline-data';
import { listScenarios, loadSimScenario } from './scenario';

const out = (s = '') => process.stdout.write(`${s}\n`);
const args = process.argv.slice(2);
const verbose = args.includes('-v');
const only = args.find((a) => !a.startsWith('-'));
const config = loadConfig({ MOCK: '1', SIM: '1' });
const data = loadSnapshot(config.fixturesDir);
const names = listScenarios(config.scenariosDir).map((s) => s.name);
let failed = 0;
for (const name of names.filter((n) => !only || n === only)) {
  const sc = loadSimScenario(config.scenariosDir, name);
  if (!sc.game) {
    out(`– ${name}: solo champ select (se prueba en los tests)`);
    continue;
  }
  const meta = simMeta(sc.metaProfile).service;
  const frames = runScenario(sc, { config, data, meta });
  const fails = evaluate(sc, frames, data);
  out(
    `${fails.length === 0 ? '✓' : '✗'} ${name} — ${sc.title} (vuelve atrás: ${flipFlops(frames)})`,
  );
  const item = (id: number) => data.items.find((i) => i.id === id)?.name ?? String(id);
  if (verbose)
    for (const f of frames)
      out(
        `   ${String(f.t).padStart(5)}s  ${f.rec ? `${f.rec.stage?.padEnd(11)} → ${item(f.rec.nextItemId)}${f.rec.boots ? ` (botas: ${item(f.rec.boots.itemId)})` : ''}` : '—'}  | amenaza: ${f.threat?.mainThreat ?? '-'}${f.events.length ? `  | eventos: ${f.events.map((e) => e.type).join(',')}` : ''}`,
      );
  for (const f of fails) out(`   ✗ ${f}`);
  failed += fails.length;
}
void fs;
void path;
process.exit(failed > 0 ? 1 : 0);
