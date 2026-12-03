import type { AccessStore } from '../access/store';

export interface MetricEvent {
  type: 'game' | 'mode' | 'champion' | 'feature';
  key: string;
}

/**
 * Métricas anónimas: solo contadores («se analizó una partida», «modo aram», «campeón 103», «usó importar runas»). Sin Riot ID ni datos
 * personales. Se juntan en memoria y se mandan juntas al proxy; si el usuario apaga la opción no sale nada. Nunca lanza.
 */
export class Telemetry {
  private pending = new Map<string, { type: MetricEvent['type']; key: string; n: number }>();
  private timer: NodeJS.Timeout | null = null;
  constructor(
    private readonly access: AccessStore | undefined,
    private readonly enabled: () => boolean,
    private readonly flushMs = 5 * 60_000,
  ) {}

  note(type: MetricEvent['type'], key: string): void {
    if (!this.enabled() || !this.access || this.access.mode !== 'proxy') return;
    const safe = String(key)
      .toLowerCase()
      .replace(/[^\w.-]/g, '_')
      .slice(0, 40);
    if (!safe) return;
    const k = `${type}:${safe}`;
    const cur = this.pending.get(k);
    if (cur) cur.n++;
    else this.pending.set(k, { type, key: safe, n: 1 });
    if (!this.timer) {
      this.timer = setTimeout(() => void this.flush(), this.flushMs);
      this.timer.unref();
    }
  }

  size(): number {
    return this.pending.size;
  }

  async flush(): Promise<boolean> {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    if (!this.pending.size || !this.access) return true;
    const events = [...this.pending.values()].slice(0, 100);
    this.pending.clear();
    if (!this.enabled()) return true;
    const ok = await this.access.post('/api/metrics', { events });
    if (!ok)
      for (const e of events) {
        // Sin red: se reintenta en el próximo ciclo.
        this.pending.set(`${e.type}:${e.key}`, e);
      }
    return ok;
  }
}
