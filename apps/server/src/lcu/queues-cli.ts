import { loadConfig } from '../config';
import { LcuApi } from './api';
import { resolveCredentials } from './credentials';
import { LcuHttp } from './http';
import { formatQueues, parseQueues } from './queues';

/** `pnpm queues:list` con el cliente de LoL abierto: qué colas hay, su id y si están disponibles ahora. Solo lee. */
const out = (s: string) => process.stdout.write(`${s}\n`);
const config = loadConfig();
const creds = await resolveCredentials({ lockfilePath: config.lockfilePath });
if (!creds) {
  out(
    '✗ No encontré el cliente. Abrí League of Legends e iniciá sesión (o revisá LOL_LOCKFILE_PATH en tu .env).',
  );
  process.exit(1);
}
let code = 0;
try {
  const queues = parseQueues(await new LcuApi(new LcuHttp(creds)).queues());
  if (queues.length === 0) {
    out('✗ El cliente no devolvió colas (¿ya iniciaste sesión?).');
    code = 1;
  } else for (const l of formatQueues(queues)) out(l);
} catch (err) {
  out(`✗ Falló la consulta a la LCU: ${String(err)}`);
  code = 1;
}
process.exit(code);
