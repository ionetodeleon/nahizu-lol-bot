import { loadConfig } from '../config';
import { createLogger } from '../logger';
import { DdragonService } from './service';

const config = loadConfig();
const log = createLogger(config);
const service = new DdragonService({
  dataDir: config.dataDir,
  locales: [config.ddragonLocale, 'en_US'],
  log,
});
const status = await service.refresh();
process.stdout.write(`${JSON.stringify(status, null, 2)}\n`);
process.exit(status.source === 'none' ? 1 : 0);
