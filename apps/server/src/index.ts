import { buildApp } from './app';
import { loadConfig } from './config';
import { DdragonService } from './ddragon/service';
import { LcuService } from './lcu/service';
import { createLogger } from './logger';
import { StateStore } from './state';

const config = loadConfig();
const log = createLogger(config);

const ddragon = new DdragonService({
  dataDir: config.dataDir,
  // La locale de la UI primero; en_US queda cacheada para el prompt del LLM.
  locales: [...new Set([config.ddragonLocale, 'en_US'])],
  log,
});

const state = new StateStore(config);
const { app } = await buildApp({ config, log, ddragon, state });

// Modo mock (fase 3) reemplaza a la LCU; mientras tanto queda desactivada.
const lcu = config.mock
  ? undefined
  : new LcuService({
      lockfilePath: config.lockfilePath,
      log,
      handlers: {
        onStatus: (s) => state.setConnection('lcu', s),
        onPhase: (p) => state.setPhase(p),
        onSummoner: (s) => state.setSummoner(s),
        onChampSelect: (c) => state.setChampSelect(c),
      },
    });

// Data Dragon se carga en segundo plano: el server responde desde el arranque.
void ddragon.refresh().catch((err) => log.error({ err }, 'Data Dragon: fallo inesperado'));

try {
  await app.listen({ port: config.port, host: config.host });
} catch (err) {
  log.error({ err }, 'No se pudo iniciar el server');
  process.exit(1);
}

lcu?.start();

for (const sig of ['SIGINT', 'SIGTERM'] as const) {
  process.on(sig, () => void Promise.all([lcu?.stop(), app.close()]).then(() => process.exit(0)));
}
