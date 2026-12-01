import { buildApp } from './app';
import { loadConfig } from './config';
import { DdragonService } from './ddragon/service';
import { createLogger } from './logger';

const config = loadConfig();
const log = createLogger(config);

const ddragon = new DdragonService({
  dataDir: config.dataDir,
  // La locale de la UI primero; en_US queda cacheada para el prompt del LLM.
  locales: [...new Set([config.ddragonLocale, 'en_US'])],
  log,
});

const { app } = await buildApp({ config, log, ddragon });

// Data Dragon se carga en segundo plano: el server responde desde el arranque.
void ddragon.refresh().catch((err) => log.error({ err }, 'Data Dragon: fallo inesperado'));

try {
  await app.listen({ port: config.port, host: config.host });
} catch (err) {
  log.error({ err }, 'No se pudo iniciar el server');
  process.exit(1);
}

for (const sig of ['SIGINT', 'SIGTERM'] as const) {
  process.on(sig, () => void app.close().then(() => process.exit(0)));
}
