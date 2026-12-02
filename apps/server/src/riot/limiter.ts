export interface RiotLimits {
  /** Pedidos por ventana corta (Riot: 20 por 1 s). Por defecto 18 (margen del 10 %). */
  perShortWindow: number;
  /** Pedidos por ventana larga (Riot: 100 por 2 min). Por defecto 95 (margen del 5 %). */
  perLongWindow: number;
  shortWindowMs: number;
  longWindowMs: number;
}

/** Límites de la key personal (20/1 s y 100/2 min) con un pequeño margen. */
export const DEFAULT_LIMITS: RiotLimits = {
  perShortWindow: 18,
  perLongWindow: 95,
  shortWindowMs: 1000,
  longWindowMs: 120_000,
};

/** Prioridades (0 = la más alta). La UI y el scouting van antes que el recolector de la meta. */
export const Priority = { interactive: 1, scouting: 3, meta: 7 } as const;

interface Job {
  priority: number;
  seq: number;
  start: () => void;
  cancel: (err: Error) => void;
}

/**
 * Cola de un host de Riot (los límites son por región/plataforma) con prioridades y **ventanas deslizantes**.
 *
 * Por qué no `bottleneck` con `reservoir`: esa es una ventana FIJA que se rellena en ticks propios, así que puede lanzar `N` pedidos justo antes del tick
 * y otros `N` justo después; Riot cuenta en sus propias ventanas y vería `2N` en un instante → 429. Acá cada inicio de pedido queda registrado y un pedido
 * solo arranca si en los últimos `shortWindowMs` hubo menos de `perShortWindow` y en los últimos `longWindowMs` menos de `perLongWindow`.
 * Además se separan los inicios por `shortWindowMs / perShortWindow` para no mandar ráfagas.
 *
 * Los pedidos arrancan de a uno (en orden de prioridad y llegada) pero se ejecutan en paralelo. Ante un 429, `blockFor` frena todo el host.
 */
export class HostLimiter {
  private queue: Job[] = [];
  private starts: number[] = [];
  private seq = 0;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private blockedUntil = 0;
  private stopped = false;
  private readonly gapMs: number;

  constructor(
    private readonly limits: RiotLimits = DEFAULT_LIMITS,
    private readonly now: () => number = Date.now,
  ) {
    this.gapMs = Math.ceil(limits.shortWindowMs / limits.perShortWindow);
  }

  /** Encola `fn`; se ejecuta cuando haya cupo. Devuelve su resultado. */
  schedule<T>(priority: number, fn: () => Promise<T>): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      if (this.stopped) return reject(new Error('limiter detenido'));
      const job: Job = {
        priority,
        seq: this.seq++,
        start: () => {
          fn().then(resolve, reject);
        },
        cancel: reject,
      };
      // Inserción ordenada: menor prioridad numérica primero; a igual prioridad, el más viejo.
      let i = this.queue.length;
      while (i > 0 && this.queue[i - 1]!.priority > priority) i--;
      this.queue.splice(i, 0, job);
      this.pump();
    });
  }

  /** Frena todos los pedidos de este host durante `ms` (Retry-After de un 429). */
  blockFor(ms: number): void {
    this.blockedUntil = Math.max(this.blockedUntil, this.now() + ms);
  }

  /** Cuánto falta para poder arrancar el próximo pedido (0 = ya). */
  private waitMs(): number {
    const t = this.now();
    const { shortWindowMs, longWindowMs, perShortWindow, perLongWindow } = this.limits;
    while (this.starts.length > 0 && this.starts[0]! <= t - longWindowMs) this.starts.shift();
    let wait = Math.max(0, this.blockedUntil - t);
    const last = this.starts.at(-1);
    if (last !== undefined) wait = Math.max(wait, last + this.gapMs - t);
    if (this.starts.length >= perLongWindow)
      wait = Math.max(wait, this.starts[this.starts.length - perLongWindow]! + longWindowMs - t);
    const inShort = this.starts.filter((s) => s > t - shortWindowMs);
    if (inShort.length >= perShortWindow)
      wait = Math.max(wait, inShort[inShort.length - perShortWindow]! + shortWindowMs - t);
    return wait;
  }

  private pump(): void {
    if (this.timer || this.stopped) return;
    for (;;) {
      const job = this.queue[0];
      if (!job) return;
      const wait = this.waitMs();
      if (wait > 0) {
        this.timer = setTimeout(() => {
          this.timer = undefined;
          this.pump();
        }, wait);
        return;
      }
      this.queue.shift();
      this.starts.push(this.now());
      job.start();
    }
  }

  get pending(): number {
    return this.queue.length;
  }

  stop(): Promise<void> {
    this.stopped = true;
    if (this.timer) clearTimeout(this.timer);
    this.timer = undefined;
    for (const job of this.queue) job.cancel(new Error('limiter detenido'));
    this.queue = [];
    return Promise.resolve();
  }
}

/**
 * Límites de Riot desde `RIOT_LIMITS` (`pedidos/segundos,pedidos/segundos`, por ejemplo `18/1,95/120`). Con una Production Key
 * (500/10 s y 30.000/10 min por región) alcanza con cambiar esta variable, sin tocar código. Vacío o inválido: los de la key personal.
 */
export function parseRiotLimits(v: string | undefined): RiotLimits {
  const parts = (v ?? '')
    .split(',')
    .map((x) => x.split('/').map(Number))
    .filter(
      (x): x is [number, number] => x.length === 2 && x.every((n) => Number.isFinite(n) && n > 0),
    );
  if (parts.length === 0) return DEFAULT_LIMITS;
  const [short, long] = [...parts].sort((a, b) => a[1] - b[1]);
  const [ps, ss] = short!;
  const [pl, sl] = long ?? short!;
  return {
    perShortWindow: ps,
    perLongWindow: pl,
    shortWindowMs: ss * 1000,
    longWindowMs: sl * 1000,
  };
}
