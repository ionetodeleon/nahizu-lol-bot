import { describe, expect, it, vi } from 'vitest';
import { LookupService, matchToProfile, type LookupApi } from '../src/lookup/service';
import { fakeLookupApi } from '../src/sim/fake-lookup';
import { RiotApiError } from '../src/riot/client';

const base = (over: Partial<LookupApi> = {}): LookupApi => ({ ...fakeLookupApi, ...over });
const svc = (api: LookupApi | undefined, now = () => 1_000) =>
  new LookupService({ api, platform: () => 'la2', now });

describe('LookupService', () => {
  it('Riot ID con espacio: lo busca y devuelve rango, partidas con hechizos y runas', async () => {
    const account = vi.fn(fakeLookupApi.account);
    const r = await svc(base({ account })).lookup('Hide on bush#KR1');
    expect(account).toHaveBeenCalledWith('la2', 'Hide on bush', 'KR1');
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.profile.summoner?.gameName).toBe('Hide on bush');
    expect(r.profile.ranked[0]).toMatchObject({ tier: 'DIAMOND', division: 'II', lp: 47 });
    expect(r.profile.matches).toHaveLength(10);
    expect(r.profile.matches[0]!.spells).toEqual([4, 14]);
    expect(r.profile.matches[0]!.runes).toEqual({
      keystoneId: 8112,
      primaryStyleId: 8100,
      subStyleId: 8300,
    });
    expect(r.profile.masteries[0]).toMatchObject({ championId: 157, points: 812_345 });
  });

  it('sin etiqueta → invalid (no consulta a Riot)', async () => {
    const account = vi.fn();
    const r = await svc(base({ account })).lookup('Hide on bush');
    expect(r).toMatchObject({ ok: false, code: 'invalid' });
    expect(account).not.toHaveBeenCalled();
  });

  it('cuenta inexistente → not_found con el nombre en el mensaje', async () => {
    const r = await svc(base()).lookup('Nadie#0000');
    expect(r).toMatchObject({ ok: false, code: 'not_found' });
    if (!r.ok) expect(r.message).toContain('Nadie#0000');
  });

  it('404 de Riot → not_found; 429 → busy', async () => {
    const notFound = base({
      account: async () => {
        throw new RiotApiError(404, 'h', '/p');
      },
    });
    expect(await svc(notFound).lookup('A#B1')).toMatchObject({ code: 'not_found' });
    const limited = base({
      account: async () => {
        throw new RiotApiError(429, 'h', '/p');
      },
    });
    expect(await svc(limited).lookup('A#B1')).toMatchObject({ code: 'busy' });
  });

  it('sin API → no_key', async () => {
    expect(await svc(undefined).lookup('A#B1')).toMatchObject({ ok: false, code: 'no_key' });
  });

  it('cachea: la segunda consulta no vuelve a pedir la cuenta', async () => {
    const account = vi.fn(fakeLookupApi.account);
    const s = svc(base({ account }));
    await s.lookup('hide on bush#kr1');
    await s.lookup('Hide on bush#KR1');
    expect(account).toHaveBeenCalledTimes(1);
  });

  it('matchToProfile: ignora partidas donde el jugador no está', async () => {
    const m = await fakeLookupApi.scoutMatch('la2', 'LA2_9100000');
    expect(matchToProfile(m!, 'otro')).toBeNull();
  });
});
