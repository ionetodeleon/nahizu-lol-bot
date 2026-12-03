import { describe, expect, it } from 'vitest';
import { bearerOk, callerOf, loadCronEnv, runMetaCron } from '../src/cron.js';
import { memoryKV } from '../src/kv.js';

const env = loadCronEnv({ CRON_SECRET: 's3', META_DISPATCH_TOKEN: 'github_pat_x' });

function fakeGithub(running: 'in_progress' | 'queued' | null, dispatchStatus = 204) {
  const calls: Array<{ url: string; method: string; body?: string; auth?: string }> = [];
  const f = (async (url: string, init?: RequestInit) => {
    const headers = init?.headers as Record<string, string> | undefined;
    calls.push({ url, method: init?.method ?? 'GET', body: init?.body as string | undefined, auth: headers?.Authorization });
    if (url.includes('/runs?'))
      return new Response(JSON.stringify({ total_count: url.includes(`status=${running}`) ? 1 : 0 }), { status: 200 });
    return new Response(null, { status: dispatchStatus });
  }) as unknown as typeof fetch;
  return { f, calls };
}

describe('cron de la meta', () => {
  it('autoriza solo con el secreto exacto', () => {
    expect(bearerOk('Bearer s3', 's3')).toBe(true);
    expect(bearerOk('Bearer s4', 's3')).toBe(false);
    expect(bearerOk('Bearer s3', undefined)).toBe(false);
    expect(bearerOk(null, 's3')).toBe(false);
    expect(bearerOk('s3', 's3')).toBe(false);
  });
  it('lanza el workflow con 120 min y publicando', async () => {
    const { f, calls } = fakeGithub(null);
    const kv = memoryKV();
    expect(await runMetaCron(env, f, kv)).toEqual({ ok: true, action: 'dispatched' });
    const d = calls.at(-1)!;
    expect(d.method).toBe('POST');
    expect(d.url).toContain('/repos/ionetodeleon/nahizu-lol-bot/actions/workflows/meta.yml/dispatches');
    expect(JSON.parse(d.body!)).toEqual({ ref: 'main', inputs: { minutes: '120', publish: 'true' } });
    expect(d.auth).toBe('Bearer github_pat_x');
    expect(await kv.get('cron:meta:last')).toContain('lanzada');
    expect(callerOf('cron-job.org/1.0')).toBe('cron-job.org');
    expect(callerOf('vercel-cron/1.0')).toBe('Vercel Cron');
    expect(callerOf(null)).toBe('desconocido');
    expect(callerOf('Mi Cosa <script>')).toBe('Mi Cosa script');
  });
  it('no lanza otra si hay una en curso o en cola', async () => {
    for (const s of ['in_progress', 'queued'] as const) {
      const { f, calls } = fakeGithub(s);
      expect(await runMetaCron(env, f)).toEqual({ ok: true, action: 'skipped-running' });
      expect(calls.some((c) => c.method === 'POST')).toBe(false);
    }
  });
  it('avisa si falta el token o GitHub rechaza', async () => {
    expect((await runMetaCron({ ...env, token: undefined }, fakeGithub(null).f)).ok).toBe(false);
    const r = await runMetaCron(env, fakeGithub(null, 403).f);
    expect(r).toMatchObject({ ok: false, status: 502 });
  });
});
