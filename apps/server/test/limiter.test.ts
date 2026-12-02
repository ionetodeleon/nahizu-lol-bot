import { describe, expect, it } from 'vitest';
import { HostLimiter, type RiotLimits } from '../src/riot/limiter';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Corre `n` trabajos y devuelve el instante de arranque de cada uno (relativo al primero). */
async function startTimes(limiter: HostLimiter, n: number, priority = 5): Promise<number[]> {
  const starts: number[] = [];
  const t0 = Date.now();
  await Promise.all(
    Array.from({ length: n }, () =>
      limiter.schedule(priority, async () => {
        starts.push(Date.now() - t0);
      }),
    ),
  );
  return starts.sort((a, b) => a - b);
}

/** Máximo de arranques dentro de cualquier ventana deslizante de `windowMs`. */
const maxInWindow = (starts: number[], windowMs: number) =>
  Math.max(...starts.map((s) => starts.filter((x) => x >= s && x < s + windowMs).length));

describe('HostLimiter (ventanas deslizantes)', () => {
  it('nunca supera el límite corto en NINGUNA ventana deslizante (sin ráfagas dobles en el borde)', async () => {
    const limits: RiotLimits = {
      perShortWindow: 4,
      perLongWindow: 1000,
      shortWindowMs: 200,
      longWindowMs: 10_000,
    };
    const starts = await startTimes(new HostLimiter(limits), 16);
    // Se mide en una ventana algo menor que la real: tolera el jitter del event loop y aun así detectaría una ráfaga doble (8 en pocos ms).
    expect(maxInWindow(starts, 170)).toBeLessThanOrEqual(4);
    expect(starts.at(-1)!).toBeGreaterThanOrEqual(600); // 16 pedidos a 4 cada 200 ms no pueden terminar antes
  });

  it('respeta la ventana larga con una ventana deslizante', async () => {
    const limits: RiotLimits = {
      perShortWindow: 100,
      perLongWindow: 5,
      shortWindowMs: 100,
      longWindowMs: 500,
    };
    const starts = await startTimes(new HostLimiter(limits), 12);
    expect(maxInWindow(starts, 470)).toBeLessThanOrEqual(5);
    expect(starts[5]! - starts[0]!).toBeGreaterThanOrEqual(480); // el 6.º espera a que venza el 1.º
  });

  it('separa los arranques (no manda ráfagas): con 20/s, al menos ~50 ms entre pedidos', async () => {
    const limits: RiotLimits = {
      perShortWindow: 20,
      perLongWindow: 1000,
      shortWindowMs: 1000,
      longWindowMs: 60_000,
    };
    const starts = await startTimes(new HostLimiter(limits), 5);
    for (let i = 1; i < starts.length; i++)
      expect(starts[i]! - starts[i - 1]!).toBeGreaterThanOrEqual(45);
  });

  it('respeta prioridades: lo urgente que llega después pasa delante de lo que ya esperaba', async () => {
    const limiter = new HostLimiter({
      perShortWindow: 2,
      perLongWindow: 1000,
      shortWindowMs: 200,
      longWindowMs: 10_000,
    });
    const order: string[] = [];
    const run = (name: string, priority: number) =>
      limiter.schedule(priority, async () => void order.push(name));
    const lows = [run('low1', 7), run('low2', 7), run('low3', 7), run('low4', 7)];
    await sleep(20); // low1 ya arrancó; el resto espera cupo
    const high = run('HIGH', 1);
    await Promise.all([...lows, high]);
    expect(order.indexOf('HIGH')).toBeLessThan(order.indexOf('low2'));
    expect(order.slice(0, 3)).toEqual(['low1', 'HIGH', 'low2']);
  });

  it('a igual prioridad respeta el orden de llegada', async () => {
    const limiter = new HostLimiter({
      perShortWindow: 2,
      perLongWindow: 1000,
      shortWindowMs: 100,
      longWindowMs: 10_000,
    });
    const order: number[] = [];
    await Promise.all(
      [1, 2, 3, 4, 5].map((n) => limiter.schedule(5, async () => void order.push(n))),
    );
    expect(order).toEqual([1, 2, 3, 4, 5]);
  });

  it('blockFor (429 / Retry-After) frena todo lo pendiente', async () => {
    const limiter = new HostLimiter({
      perShortWindow: 100,
      perLongWindow: 1000,
      shortWindowMs: 100,
      longWindowMs: 10_000,
    });
    const t0 = Date.now();
    await limiter.schedule(5, async () => {});
    limiter.blockFor(300);
    const at = await limiter.schedule(5, async () => Date.now() - t0);
    expect(at).toBeGreaterThanOrEqual(290);
  });

  it('los pedidos se ejecutan en paralelo (el límite es de arranques, no de concurrencia)', async () => {
    const limiter = new HostLimiter({
      perShortWindow: 50,
      perLongWindow: 1000,
      shortWindowMs: 100,
      longWindowMs: 10_000,
    });
    const t0 = Date.now();
    await Promise.all(Array.from({ length: 5 }, () => limiter.schedule(5, () => sleep(150))));
    expect(Date.now() - t0).toBeLessThan(450); // en serie serían ≥ 750 ms
  });

  it('stop() rechaza lo que quedaba en cola', async () => {
    const limiter = new HostLimiter({
      perShortWindow: 1,
      perLongWindow: 1000,
      shortWindowMs: 1000,
      longWindowMs: 10_000,
    });
    const first = limiter.schedule(5, async () => 'ok');
    const queued = limiter.schedule(5, async () => 'nunca');
    await first;
    await limiter.stop();
    await expect(queued).rejects.toThrow(/detenido/);
  });

  it('los límites por defecto son más estrictos que los de Riot (20/1 s y 100/2 min)', async () => {
    const { DEFAULT_LIMITS } = await import('../src/riot/limiter');
    expect(DEFAULT_LIMITS.perShortWindow).toBeLessThan(20);
    expect(DEFAULT_LIMITS.perLongWindow).toBeLessThan(100);
    expect(DEFAULT_LIMITS.shortWindowMs).toBe(1000);
    expect(DEFAULT_LIMITS.longWindowMs).toBe(120_000);
  });
});
