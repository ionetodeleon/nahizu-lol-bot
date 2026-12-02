/**
 * `pnpm proxy:invite crear "Juan" [--usos 1] [--vence 30d] [--ia-dia 400] [--riot-min 40]`
 * `pnpm proxy:invite listar`
 * `pnpm proxy:invite revocar <código o nombre>`
 * Necesita UPSTASH_REDIS_REST_URL y UPSTASH_REDIS_REST_TOKEN (en el `.env` de la raíz o en el entorno).
 */
import process from 'node:process';
import { formatRows, listRows, parseExpiry } from '../src/admin.js';
import { loadConfig } from '../src/config.js';
import { createInvite, findInvite, revokeInvite } from '../src/invites.js';
import { upstash } from '../src/kv.js';

const out = (s = '') => process.stdout.write(`${s}\n`);
const [cmd, ...rest] = process.argv.slice(2);
const flag = (name: string): string | undefined => {
  const i = rest.indexOf(`--${name}`);
  return i >= 0 ? rest[i + 1] : undefined;
};
const positional = rest.filter(
  (a, i) => !a.startsWith('--') && !(i > 0 && rest[i - 1]!.startsWith('--')),
);

const url = process.env.UPSTASH_REDIS_REST_URL;
const token = process.env.UPSTASH_REDIS_REST_TOKEN;
if (!url || !token) {
  out(
    'Faltan UPSTASH_REDIS_REST_URL y UPSTASH_REDIS_REST_TOKEN (los das Upstash → tu base → REST API).',
  );
  process.exit(1);
}
const kv = upstash(url, token);
const cfg = loadConfig();

if (cmd === 'crear') {
  const name = positional.join(' ').trim();
  if (!name) {
    out(
      'Uso: pnpm proxy:invite crear "Juan" [--usos 1] [--vence 30d] [--ia-dia 400] [--riot-min 40]',
    );
    process.exit(1);
  }
  const vence = flag('vence');
  const expiresAt = vence ? parseExpiry(vence) : null;
  if (vence && expiresAt === null) {
    out('--vence tiene que ser algo como 30d, 12h o 2026-12-31');
    process.exit(1);
  }
  const num = (v: string | undefined) =>
    v !== undefined && Number.isFinite(Number(v)) ? Number(v) : undefined;
  const inv = await createInvite(kv, {
    name,
    maxUses: num(flag('usos')) ?? 1,
    expiresAt,
    ...(num(flag('ia-dia')) !== undefined ? { llmPerDay: num(flag('ia-dia'))! } : {}),
    ...(num(flag('riot-min')) !== undefined ? { riotPerMin: num(flag('riot-min'))! } : {}),
  });
  out(`Código para ${inv.name}:\n\n  ${inv.code}\n`);
  out(
    `Sirve para ${inv.maxUses} instalación${inv.maxUses === 1 ? '' : 'es'}${expiresAt ? ` y vence el ${new Date(expiresAt).toISOString().slice(0, 10)}` : ''}.`,
  );
  out('Pasáselo junto con el instalador: lo pega una sola vez al abrir la app.');
} else if (cmd === 'listar') {
  out(formatRows(await listRows(kv, cfg)));
} else if (cmd === 'revocar') {
  const q = positional.join(' ').trim();
  const inv = q ? await findInvite(kv, q) : null;
  if (!inv) {
    out('No encontré ese código (probá con el código completo o con el nombre exacto).');
    process.exit(1);
  }
  await revokeInvite(kv, inv.code);
  out(`Revocado: ${inv.name} (${inv.code}). Sus sesiones dejan de valer en el próximo pedido.`);
} else {
  out('Comandos: crear "Nombre" | listar | revocar <código o nombre>');
  process.exit(cmd ? 1 : 0);
}
