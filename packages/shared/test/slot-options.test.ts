import { describe, expect, it } from 'vitest';
import {
  DEFAULT_BUILD_CONFIG,
  buildAdvice,
  toItemRecommendation,
  type LivePlayer,
  type MetaProvider,
  type MetaSlotOption,
} from '../src';
import {
  COMPS,
  REAL_CHAMPION_MAP,
  REAL_CHAMPS as C,
  REAL_INDEX,
  rplayer,
  rsnapshot,
} from './helpers/catalog-real';

const base = { champions: REAL_CHAMPION_MAP, items: REAL_INDEX };
const opt = (id: number, winrate: number, games: number, share = 0.3): MetaSlotOption => ({
  id,
  winrate,
  games,
  share,
  reliable: games >= 30,
});
const metaWith = (bySlot: Record<number, MetaSlotOption[]>): MetaProvider => ({
  itemStat: () => undefined,
  minSample: 30,
  slotOptions: (slot) => bySlot[slot],
});
const OWNED3 = [3031, 3072, 6676, 3006]; // 3 legendarios + botas → ranura 4
const run = (
  meta: MetaProvider,
  comp: LivePlayer[] = COMPS.mixed(),
  owned = OWNED3,
  config = DEFAULT_BUILD_CONFIG,
) =>
  buildAdvice({
    ...base,
    snapshot: rsnapshot(rplayer(C.Samira, { ids: owned, position: 'bottom' }), comp, {
      time: 1500,
      gold: 4000,
    }),
    meta,
    topN: 40,
    buildConfig: config,
  });
const ids = (a: ReturnType<typeof run>) => a.build!.options.map((o) => o.item.id);

describe('ranuras 4–6: las opciones salen de la meta, con su n y winrate', () => {
  it('la ranura sigue la cantidad de legendarios: 3 → ranura 4, 4 → ranura 5, 5 → ranura 6', () => {
    const meta = metaWith({
      4: [opt(3026, 0.6, 200), opt(6694, 0.58, 200)],
      5: [opt(3139, 0.6, 200), opt(3156, 0.58, 200)],
      6: [opt(3026, 0.6, 200), opt(6694, 0.58, 200)],
    });
    expect(run(meta).build?.slot).toBe(4);
    expect(run(meta, COMPS.mixed(), [...OWNED3, 3036]).build?.slot).toBe(5);
    expect(run(meta, COMPS.mixed(), [...OWNED3, 3036, 3033]).build?.slot).toBe(6);
  });

  it('solo aparecen las opciones de la ranura (no el catálogo ni otras ranuras) y vienen con n y WR', () => {
    const meta = metaWith({
      4: [opt(6694, 0.61, 300, 0.4), opt(3026, 0.62, 200, 0.3), opt(3814, 0.55, 80, 0.2)],
    });
    const a = run(meta);
    expect(a.build?.situationalSource).toBe('meta');
    expect(new Set(ids(a))).toEqual(new Set([6694, 3026, 3814]));
    expect(a.build?.slotStats?.find((s) => s.itemId === 3026)).toMatchObject({
      games: 200,
      winrate: 0.62,
    });
    const r = toItemRecommendation(a, 1500)!;
    expect(r.slot).toBe(4);
    expect(r.slotOptions).toHaveLength(3);
    expect(r.sample).toMatchObject({ games: expect.any(Number) });
  });

  it('manda el rendimiento en la meta (Wilson): una opción floja no pasa adelante por encajar con la composición', () => {
    const meta = metaWith({ 4: [opt(6694, 0.62, 400), opt(3139, 0.47, 400), opt(3026, 0.6, 400)] });
    const a = run(meta, COMPS.mixed());
    expect(ids(a).at(-1)).toBe(3139);
    expect(['6694', '3026']).toContain(String(ids(a)[0]));
  });

  it('la composición desempata entre opciones PAREJAS (misma n y winrate)', () => {
    const tied = [opt(6694, 0.6, 300), opt(3156, 0.6, 300), opt(3026, 0.6, 300)];
    const ap = run(metaWith({ 4: tied }), COMPS.ap());
    const ad = run(metaWith({ 4: tied }), COMPS.ad());
    expect([3156, 3139]).toContain(ap.next?.item.id); // contra AP sube la resistencia mágica (Maw / Mercurial)
    expect([3156, 3139]).not.toContain(ad.next?.item.id); // contra AD, no
  });

  it('una amenaza fuerte y REAL (asesinos adelantados) puede adelantar Ángel Guardián aunque tenga peor WR; atrasados, no', () => {
    const meta = metaWith({ 4: [opt(6694, 0.62, 400), opt(3072, 0.6, 400), opt(3026, 0.53, 400)] });
    const team = (assassins: LivePlayer[]) => [
      ...assassins,
      rplayer(C.Karma, { ids: [3089, 3116] }),
      rplayer(C.Lux, { ids: [3089, 3116] }),
      rplayer(C.Veigar, { ids: [3089, 3116] }),
    ];
    const behind = run(
      meta,
      team([rplayer(C.Zed, { kills: 1, deaths: 6 }), rplayer(C.LeeSin, { kills: 1, deaths: 6 })]),
    );
    expect(ids(behind)[0]).not.toBe(3026);
    const k = { kills: 6, deaths: 1, assists: 4 };
    const ahead = run(
      meta,
      team([
        rplayer(C.Zed, { ids: [3142, 3157], ...k }),
        rplayer(C.LeeSin, { ids: [3142, 3157], ...k }),
      ]),
    );
    expect(ids(ahead)[0]).toBe(3026);
  });

  it('sin datos por ranura (base vieja) se usa el pool de ítems finales como antes', () => {
    const meta: MetaProvider = {
      itemStat: () => undefined,
      minSample: 30,
      slotOptions: () => undefined,
      situationalPool: () =>
        [3156, 3026, 3139, 3814].map((id) => ({ id, games: 40, winrate: 0.5, pickrate: 0.3 })),
    };
    const a = run(meta);
    expect(a.build?.slot).toBeNull();
    expect(a.build?.situationalSource).toBe('meta'); // del pool de finales
  });

  it('con menos de 2 opciones utilizables en la ranura no se usa (cae al pool)', () => {
    const a = run(metaWith({ 4: [opt(3031, 0.6, 300), opt(3072, 0.6, 300)] })); // ya los tiene
    expect(a.build?.slot).toBeNull();
  });
});
