import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

/** Token aleatorio del acceso desde la red local: va en la URL del QR y después en una cookie. Se guarda en la carpeta de datos (solo este equipo). */
export class LanToken {
  private value: string;
  private readonly file: string;

  constructor(dataDir: string) {
    this.file = path.join(dataDir, 'lan-token');
    let t = '';
    try {
      t = fs.readFileSync(this.file, 'utf8').trim();
    } catch {
      /* primera vez */
    }
    this.value = /^[A-Za-z0-9_-]{24,}$/.test(t) ? t : this.rotate();
  }

  get current(): string {
    return this.value;
  }

  /** Genera uno nuevo: los celulares que ya habían entrado dejan de tener acceso. */
  rotate(): string {
    this.value = crypto.randomBytes(24).toString('base64url');
    try {
      fs.mkdirSync(path.dirname(this.file), { recursive: true });
      fs.writeFileSync(this.file, this.value, { mode: 0o600 });
    } catch {
      /* sin disco: queda solo en memoria */
    }
    return this.value;
  }

  verify(candidate: string | undefined | null): boolean {
    if (!candidate) return false;
    const a = Buffer.from(candidate);
    const b = Buffer.from(this.value);
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  }
}

export const COOKIE = 'nahizu_t';

/** Lee el valor de la cookie `nahizu_t` de un encabezado `Cookie`. */
export function tokenFromCookie(header: string | undefined): string | null {
  for (const part of (header ?? '').split(';')) {
    const [k, ...v] = part.trim().split('=');
    if (k === COOKIE) return decodeURIComponent(v.join('='));
  }
  return null;
}
