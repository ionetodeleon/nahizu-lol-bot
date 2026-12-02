/** `pnpm meta:aggregate` — recalcula todos los agregados desde las filas de participantes (p. ej. tras cambiar la lógica). */
import { loadConfig } from '../config';
import { openMetaRuntime } from './runtime';

const rt = await openMetaRuntime(loadConfig());
const groups = rt.store.aggregateAll();
process.stdout.write(`Agregados recalculados para ${groups} combinaciones parche/campeón/rol.\n`);
rt.db.close();
