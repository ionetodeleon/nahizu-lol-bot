import { audit, recordError } from '../../proxy/src/audit.js';
import { createTicket } from '../../proxy/src/feedback.js';
import { createInvite } from '../../proxy/src/invites.js';
import { memoryKV, type KV } from '../../proxy/src/kv.js';
import { dayIndex } from '../../proxy/src/quota.js';
import { recordMetrics } from '../../proxy/src/telemetry.js';

/** Datos de mentira para probar el panel sin Upstash (`ADMIN_DEMO=1`): lo usa el escenario de verificación. */
export async function demoKV(now = Date.now()): Promise<KV> {
  const kv = memoryKV();
  const tz = -180;
  const today = dayIndex(now, tz);
  for (const [name, llm, riot] of [
    ['Juan', 40, 220],
    ['Ana', 12, 90],
    ['Beto', 0, 0],
  ] as const) {
    const inv = await createInvite(kv, { name }, now - 20 * 86_400_000);
    if (llm || riot) {
      await kv.sadd(`invite:${inv.code}:installs`, `inst-${name}`);
      await kv.set(`install:inst-${name}:ver`, name === 'Ana' ? '0.8.0' : '0.8.1');
      await kv.set(`invite:${inv.code}:last`, String(now - 3600_000));
      for (let d = 0; d < 7; d++) {
        await kv.set(`ud:${inv.code}:${today - d}:llm`, String(Math.round((llm * (7 - d)) / 7)));
        await kv.set(`ud:${inv.code}:${today - d}:riot`, String(Math.round((riot * (d + 3)) / 10)));
      }
    }
  }
  for (const v of ['0.8.1', '0.8.0']) {
    await kv.sadd('vers', v);
    await kv.sadd(`ver:${v}`, `inst-${v}`);
  }
  for (let d = 0; d < 10; d++)
    await recordMetrics(
      kv,
      `u${d % 4}`,
      {
        events: [
          { type: 'game', key: 'analyzed', n: 2 + d },
          { type: 'mode', key: d % 3 ? 'classic' : 'aram', n: 2 },
          { type: 'champion', key: '103', n: 1 },
          { type: 'feature', key: 'voice', n: 1 },
        ],
      },
      today - d,
    );
  await createTicket(
    kv,
    {
      text: 'No me importa las runas en ARAM.',
      category: 'bug',
      state: '{"version":"0.8.1","os":"win32"}',
      log: 'línea 1\nlínea 2',
    },
    'Juan',
    now - 7200_000,
  );
  await recordError(kv, 'riot', 'Riot respondió 503', now - 600_000);
  await audit(kv, {
    at: now - 86_400_000,
    who: 'ionetodeleon',
    action: 'invite.create',
    detail: 'Juan',
  });
  return kv;
}
