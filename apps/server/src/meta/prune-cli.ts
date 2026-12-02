/** `pnpm meta:prune` — conserva las filas por participante solo del parche vigente y el anterior; los agregados de los parches viejos se mantienen. */
import { loadConfig } from '../config';
import { openMetaRuntime } from './runtime';

const rt = await openMetaRuntime(loadConfig());
const before = rt.store.size().bytes;
const r = rt.store.pruneParticipants(rt.patch, { vacuum: true });
const after = rt.store.size().bytes;
const mb = (n: number) => `${(n / 1_048_576).toFixed(1)} MB`;
process.stdout.write(
  `Parche vigente ${rt.patch}. Se conservan las filas de: ${r.keptPatches.join(', ') || '(ninguno)'}.\n` +
    `Se borraron ${r.deleted} filas de ${r.prunedPatches.length ? r.prunedPatches.join(', ') : 'ningún parche'} (los agregados se mantienen). Base: ${mb(before)} → ${mb(after)}.\n`,
);
rt.db.close();
