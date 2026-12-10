/** `pnpm meta:prune` — conserva las filas por participante solo del parche vigente y el anterior; los agregados de los parches viejos se mantienen. */
import { loadConfig } from '../config';
import { openMetaRuntime } from './runtime';
import { writeStepSummary } from './step-summary';

const rt = await openMetaRuntime(loadConfig());
const before = rt.store.size().bytes;
const r = rt.store.pruneParticipants(rt.patch, { vacuum: true, always: true });
const after = rt.store.size().bytes;
const mb = (n: number) => `${(n / 1_048_576).toFixed(1)} MB`;
process.stdout.write(
  `Parche vigente ${rt.patch}. Se conservan las filas de: ${r.keptPatches.join(', ') || '(ninguno)'}.\n` +
    `Se borraron ${r.deleted} filas de ${r.prunedPatches.length ? r.prunedPatches.join(', ') : 'ningún parche'} (los agregados se mantienen). Base: ${mb(before)} → ${mb(after)}.\n`,
);
const tables = rt.store
  .size()
  .tables.filter((t) => t.bytes !== null)
  .sort((a, b) => (b.bytes ?? 0) - (a.bytes ?? 0))
  .slice(0, 4)
  .map((t) => `${t.name} ${mb(t.bytes ?? 0)} (${t.rows} filas)`)
  .join(' · ');
process.stdout.write(`Tablas más pesadas: ${tables}.\n`);
writeStepSummary(
  `### Base de la meta\n\nParche vigente ${rt.patch} · se conservan las filas de ${r.keptPatches.join(', ') || '—'} · **${mb(before)} → ${mb(after)}** tras podar y compactar (VACUUM).\n\n${tables}\n`,
);
rt.db.close();
