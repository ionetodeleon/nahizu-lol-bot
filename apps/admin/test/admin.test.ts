import { describe, expect, it } from 'vitest';
import { loadConfig } from '../../proxy/src/config';
import { applyControl, readControl } from '../../proxy/src/control';
import { readAudit } from '../../proxy/src/audit';
import { createTicket, listTickets } from '../../proxy/src/feedback';
import { allInvites, createInvite, getInvite } from '../../proxy/src/invites';
import { memoryKV } from '../../proxy/src/kv';
import { chargeQuota, dayIndex } from '../../proxy/src/quota';
import { recordMetrics } from '../../proxy/src/telemetry';
import {
  actCreateInvite,
  actDeleteTicket,
  actDispatch,
  actEditQuota,
  actKillSwitch,
  actMinVersion,
  actRevokeInvite,
  actTicket,
} from '../lib/actions-core';
import { loadInvites, loadMetrics, loadProxy, loadRiotWindows, loadVersions } from '../lib/data';
import { authorizeUrl, githubLogin } from '../lib/oauth';
import { isAllowedUser, signSession, verifySession } from '../lib/session';

const SECRET = 'un-secreto-de-prueba-bien-largo';
const cfg = loadConfig({ TZ_OFFSET_MIN: '0' });
const NOW = Date.UTC(2026, 5, 10, 15, 0, 0);

describe('sesión', () => {
  it('firma y verifica; rechaza firma alterada, secreto distinto y vencida', async () => {
    const c = await signSession('ionetodeleon', SECRET, NOW);
    expect((await verifySession(c, SECRET, NOW))?.user).toBe('ionetodeleon');
    const [p, s] = c.split('.');
    expect(await verifySession(`${p}.${s!.slice(0, -2)}xx`, SECRET, NOW)).toBeNull();
    expect(await verifySession(c, `${SECRET}x`, NOW)).toBeNull();
    expect(await verifySession(c, SECRET, NOW + 9 * 3600_000)).toBeNull();
    expect(await verifySession(undefined, SECRET, NOW)).toBeNull();
    expect(await verifySession(c, '', NOW)).toBeNull();
  });
  it('un secreto corto no firma', async () => {
    await expect(signSession('x', 'corto')).rejects.toThrow();
  });
  it('solo entra el usuario permitido', () => {
    expect(isAllowedUser('IoNeToDeLeOn', 'ionetodeleon')).toBe(true);
    expect(isAllowedUser('otro', 'ionetodeleon')).toBe(false);
    expect(isAllowedUser('x', '')).toBe(false);
  });
});

describe('OAuth de GitHub', () => {
  it('arma la URL con state y sin registro abierto', () => {
    const u = new URL(authorizeUrl('cid', 'st', 'https://a.test/cb'));
    expect(u.searchParams.get('state')).toBe('st');
    expect(u.searchParams.get('allow_signup')).toBe('false');
  });
  it('devuelve el login, o null si GitHub falla', async () => {
    const ok = (async (url: string | URL | Request) =>
      String(url).includes('access_token')
        ? new Response(JSON.stringify({ access_token: 't' }))
        : new Response(JSON.stringify({ login: 'ionetodeleon' }))) as typeof fetch;
    const o = { clientId: 'a', clientSecret: 'b', redirectUri: 'c' };
    expect(await githubLogin('code', o, ok)).toBe('ionetodeleon');
    const bad = (async () =>
      new Response(JSON.stringify({ error: 'bad_verification_code' }))) as typeof fetch;
    expect(await githubLogin('code', o, bad)).toBeNull();
    const boom = (async () => {
      throw new Error('red');
    }) as typeof fetch;
    expect(await githubLogin('code', o, boom)).toBeNull();
  });
});

describe('acciones: confirmación y auditoría', () => {
  it('crear código lo guarda y audita quién', async () => {
    const kv = memoryKV();
    const r = await actCreateInvite(
      kv,
      'ionetodeleon',
      { name: 'Juan', maxUses: '2', llmPerDay: '100', days: '30' },
      NOW,
    );
    expect(r.ok).toBe(true);
    const inv = (await allInvites(kv))[0]!;
    expect(inv).toMatchObject({ name: 'Juan', maxUses: 2, llmPerDay: 100 });
    expect(inv.expiresAt).toBe(NOW + 30 * 86_400_000);
    expect((await readAudit(kv))[0]).toMatchObject({
      who: 'ionetodeleon',
      action: 'invite.create',
    });
    expect((await actCreateInvite(kv, 'x', { name: '  ' })).ok).toBe(false);
  });
  it('revocar, kill switch, versión mínima, borrar ticket y lanzar workflows exigen confirmación', async () => {
    const kv = memoryKV();
    const inv = await createInvite(kv, { name: 'Ana' });
    const t = await createTicket(kv, { text: 'no anda', category: 'bug' }, 'Ana');
    let sent = 0;
    const send = async () => (sent++, true);
    for (const r of [
      await actRevokeInvite(kv, 'yo', inv.code, false),
      await actKillSwitch(kv, 'yo', true, false),
      await actMinVersion(kv, 'yo', '0.9.0', false),
      await actDeleteTicket(kv, 'yo', t.id, false),
      await actDispatch(kv, 'yo', 'release', { tag: 'v1.0.0' }, send, false),
    ])
      expect(r).toEqual({ ok: false, message: 'Falta la confirmación.' });
    expect((await getInvite(kv, inv.code))?.revoked).toBe(false);
    expect((await readControl(kv, NOW)).disabled).toBeUndefined();
    expect(await listTickets(kv)).toHaveLength(1);
    expect(sent).toBe(0);
    expect(await readAudit(kv)).toHaveLength(0);
  });
  it('confirmadas, se ejecutan y quedan en la auditoría (quién, qué, cuándo)', async () => {
    const kv = memoryKV();
    const inv = await createInvite(kv, { name: 'Ana' });
    const t = await createTicket(kv, { text: 'no anda', category: 'bug' }, 'Ana');
    expect((await actRevokeInvite(kv, 'yo', inv.code, true, NOW)).ok).toBe(true);
    expect((await getInvite(kv, inv.code))?.revoked).toBe(true);
    await actKillSwitch(kv, 'yo', true, true, NOW);
    const ctl = await readControl(kv, NOW + 10_000);
    expect(applyControl(cfg, ctl).disabled).toBe(true);
    expect((await actMinVersion(kv, 'yo', 'abc', true, NOW)).ok).toBe(false);
    await actMinVersion(kv, 'yo', '0.9.0', true, NOW + 1);
    expect(applyControl(cfg, await readControl(kv, NOW + 20_000)).minAppVersion).toBe('0.9.0');
    await actMinVersion(kv, 'yo', '', true, NOW + 2);
    expect(applyControl(cfg, await readControl(kv, NOW + 40_000)).minAppVersion).toBeUndefined();
    await actTicket(kv, 'yo', t.id, { status: 'en curso', note: 'mirando' }, NOW);
    expect((await listTickets(kv))[0]).toMatchObject({ status: 'en curso', note: 'mirando' });
    await actDeleteTicket(kv, 'yo', t.id, true, NOW);
    expect(await listTickets(kv)).toHaveLength(0);
    const sent: string[] = [];
    await actDispatch(
      kv,
      'yo',
      'meta.publish',
      { minutes: '5' },
      async () => (sent.push('x'), true),
      true,
      NOW,
    );
    const fail = await actDispatch(
      kv,
      'yo',
      'release',
      { tag: 'v9.9.9' },
      async () => false,
      true,
      NOW,
    );
    expect(fail.ok).toBe(false);
    const log = await readAudit(kv);
    expect(log.every((e) => e.who === 'yo' && e.at >= NOW)).toBe(true);
    expect(log.map((e) => e.action)).toEqual(
      expect.arrayContaining([
        'invite.revoke',
        'proxy.disable',
        'release.minVersion',
        'feedback.update',
        'feedback.delete',
        'dispatch.meta.publish',
        'dispatch.release',
      ]),
    );
    expect(log.find((e) => e.action === 'dispatch.release')?.detail).toContain('RECHAZADO');
  });
  it('editar cuotas y volver a las del proxy', async () => {
    const kv = memoryKV();
    const inv = await createInvite(kv, { name: 'Ana', llmPerDay: 10, riotPerMin: 5 });
    await actEditQuota(kv, 'yo', inv.code, { llmPerDay: '50', riotPerMin: '' });
    expect(await getInvite(kv, inv.code)).toMatchObject({ llmPerDay: 50 });
    expect((await getInvite(kv, inv.code))?.riotPerMin).toBeUndefined();
    expect((await actEditQuota(kv, 'yo', 'NAHIZU-XXXX-XXXX', {})).ok).toBe(false);
  });
});

describe('lectura de datos', () => {
  it('códigos: consumo, versiones y serie de 7 días', async () => {
    const kv = memoryKV(() => NOW);
    const inv = await createInvite(kv, { name: 'Ana' }, NOW);
    await kv.sadd(`invite:${inv.code}:installs`, 'inst-1');
    await kv.set('install:inst-1:ver', '0.8.1');
    await chargeQuota(kv, cfg, inv, 'llm', NOW);
    await chargeQuota(kv, cfg, inv, 'llm', NOW);
    const [row] = await loadInvites(kv, cfg, NOW);
    expect(row).toMatchObject({ name: 'Ana', llmToday: 2, versions: ['0.8.1'] });
    expect(row!.llmSeries).toHaveLength(7);
    expect(row!.llmSeries.at(-1)!.value).toBe(2);
  });
  it('proxy: ventana de Riot con alerta, IA del día y topes alcanzados', async () => {
    const kv = memoryKV(() => NOW);
    const [[limit, seconds]] = cfg.riotLimits as [[number, number]];
    const bucket = Math.floor(NOW / (seconds * 1000));
    await kv.incrBy(`rl:americas:${seconds}:${bucket}`, limit, 60);
    const w = (await loadRiotWindows(kv, cfg, NOW)).find(
      (x) => x.region === 'americas' && x.seconds === seconds,
    )!;
    expect(w).toMatchObject({ used: limit, pct: 100, alert: true });
    await kv.incrBy(`qlg:${dayIndex(NOW, cfg.tzOffsetMin)}`, 250, 100);
    const p = await loadProxy(kv, cfg, 1000, NOW);
    expect(p.llmToday).toBe(250);
    expect(p.errors).toEqual([]);
  });
  it('métricas: activos, partidas y los más usados', async () => {
    const kv = memoryKV(() => NOW);
    const d = dayIndex(NOW, cfg.tzOffsetMin);
    await recordMetrics(
      kv,
      'a',
      {
        events: [
          { type: 'game', key: 'analyzed', n: 3 },
          { type: 'mode', key: 'aram', n: 2 },
          { type: 'champion', key: '103', n: 1 },
        ],
      },
      d,
    );
    await recordMetrics(
      kv,
      'b',
      {
        events: [
          { type: 'mode', key: 'aram', n: 1 },
          { type: 'feature', key: 'voice', n: 4 },
        ],
      },
      d,
    );
    const m = await loadMetrics(kv, cfg, 14, NOW);
    expect(m.today.active).toBe(2);
    expect(m.weekly).toBe(2);
    expect(m.days.at(-1)).toMatchObject({ active: 2, games: 3 });
    expect(m.top.modes[0]).toEqual(['aram', 3]);
    expect(m.top.features[0]).toEqual(['voice', 4]);
  });
  it('instalaciones por versión, de la más nueva a la más vieja', async () => {
    const kv = memoryKV();
    for (const [v, ids] of [
      ['0.8.0', ['a']],
      ['0.8.1', ['b', 'c']],
      ['0.7.9', ['d']],
    ] as const) {
      await kv.sadd('vers', v);
      for (const id of ids) await kv.sadd(`ver:${v}`, id);
    }
    expect(await loadVersions(kv)).toEqual([
      { version: '0.8.1', installs: 2 },
      { version: '0.8.0', installs: 1 },
      { version: '0.7.9', installs: 1 },
    ]);
  });
});
