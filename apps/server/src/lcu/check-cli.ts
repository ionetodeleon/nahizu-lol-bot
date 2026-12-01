import { loadConfig } from '../config';
import { LcuApi } from './api';
import { resolveCredentials } from './credentials';
import { LcuHttp } from './http';

/** Diagnóstico: `pnpm lcu:check` con el cliente de LoL abierto. Nunca imprime la contraseña. */
const out = (s: string) => process.stdout.write(`${s}\n`);
const config = loadConfig();

out(`Buscando el cliente (lockfile: ${config.lockfilePath})…`);
const creds = await resolveCredentials({ lockfilePath: config.lockfilePath });
if (!creds) {
  out('✗ No encontré el cliente. ¿Está abierto? ¿Es correcta LOL_LOCKFILE_PATH en tu .env?');
  process.exit(1);
}
out(`✓ Credenciales encontradas vía ${creds.source} (puerto ${creds.port})`);

const http = new LcuHttp(creds);
const api = new LcuApi(http);
let code = 0;
try {
  const me = await api.currentSummoner();
  out(
    me
      ? `✓ Invocador: ${me.gameName}#${me.tagLine} (nivel ${me.summonerLevel})`
      : '! Sin sesión iniciada todavía (iniciá sesión en el cliente)',
  );
  out(`✓ Fase de gameflow: ${await api.gameflowPhase()}`);
  const cs = await api.champSelect();
  out(
    cs
      ? `✓ Champ select activo: campeón ${cs.myChampionId}, posición "${cs.myPosition}"`
      : '· Sin champ select activo',
  );
  const pages = (await api.perkPages()) as unknown[];
  out(`✓ Páginas de runas: ${Array.isArray(pages) ? pages.length : '?'}`);
} catch (err) {
  out(`✗ Falló una llamada a la LCU: ${String(err)}`);
  code = 1;
} finally {
  await http.close();
}
process.exit(code);
