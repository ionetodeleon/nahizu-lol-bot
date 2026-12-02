import { loadConfig } from '../config';
import { createLogger } from '../logger';
import { auditItems, autoUpgrades, formatAll, formatAudit, formatUpgrades } from './audit';
import { DdragonService } from './service';

const config = loadConfig();
const service = new DdragonService({
  dataDir: config.dataDir,
  locales: [config.ddragonLocale, 'en_US'],
  log: createLogger({ logLevel: 'warn' }),
});
const status = await service.refresh();
const data = service.get(config.ddragonLocale);
if (!data) {
  process.stderr.write(
    'No hay datos de Data Dragon (sin red y sin caché). Corré primero: pnpm ddragon:sync\n',
  );
  process.exit(1);
}
process.stdout.write(
  `${formatAudit(status.version, auditItems(data.items.filter((i) => i.purchasable)))}\n`,
);
if (process.argv.includes('--upgrades')) {
  process.stdout.write(`\n${formatUpgrades(status.version, autoUpgrades(data.items))}\n`);
}
if (process.argv.includes('--all'))
  process.stdout.write(`${formatAll(data.items.filter((i) => i.purchasable))}\n`);
