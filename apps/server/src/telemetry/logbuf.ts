import { Writable } from 'node:stream';

/** Guarda las últimas líneas del log en memoria (para adjuntarlas, ya depuradas, a un reporte de problema). */
export class LogRing extends Writable {
  private lines: string[] = [];
  constructor(private readonly max = 200) {
    super();
  }
  override _write(chunk: Buffer | string, _enc: string, cb: () => void): void {
    for (const l of chunk.toString().split('\n')) if (l.trim()) this.lines.push(l.slice(0, 400));
    if (this.lines.length > this.max) this.lines.splice(0, this.lines.length - this.max);
    cb();
  }
  tail(n = 80): string[] {
    return this.lines.slice(-n);
  }
}
