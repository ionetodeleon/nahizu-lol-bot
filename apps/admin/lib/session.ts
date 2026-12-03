/** Sesión del panel: cookie httpOnly firmada con HMAC (Web Crypto: sirve en el middleware y en el servidor). */
export const COOKIE = 'nz_admin';
export const MAX_AGE_SEC = 8 * 3600;
const enc = new TextEncoder();

const b64 = (buf: ArrayBuffer | Uint8Array): string => {
  const a = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  let s = '';
  for (const x of a) s += String.fromCharCode(x);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};
const unb64 = (s: string): string => atob(s.replace(/-/g, '+').replace(/_/g, '/'));

async function hmac(secret: string, data: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    enc.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  return b64(await crypto.subtle.sign('HMAC', key, enc.encode(data)));
}

export interface SessionData {
  user: string;
  exp: number;
}

export async function signSession(user: string, secret: string, now = Date.now()): Promise<string> {
  if (secret.length < 16) throw new Error('ADMIN_SESSION_SECRET demasiado corto (mínimo 16).');
  const payload = b64(enc.encode(JSON.stringify({ user, exp: now + MAX_AGE_SEC * 1000 })));
  return `${payload}.${await hmac(secret, payload)}`;
}

/** Devuelve el usuario si la firma y la fecha son válidas. */
export async function verifySession(
  cookie: string | undefined,
  secret: string | undefined,
  now = Date.now(),
): Promise<SessionData | null> {
  if (!cookie || !secret || secret.length < 16) return null;
  const [payload, sig] = cookie.split('.');
  if (!payload || !sig) return null;
  const expected = await hmac(secret, payload);
  if (expected.length !== sig.length) return null;
  let diff = 0;
  for (let i = 0; i < sig.length; i++) diff |= sig.charCodeAt(i) ^ expected.charCodeAt(i);
  if (diff !== 0) return null;
  try {
    const d = JSON.parse(unb64(payload)) as SessionData;
    return typeof d.user === 'string' && d.exp > now ? d : null;
  } catch {
    return null;
  }
}

/** Solo entra el usuario configurado (sin distinguir mayúsculas, como GitHub). */
export const isAllowedUser = (login: string, allowed: string): boolean =>
  !!allowed && login.toLowerCase() === allowed.toLowerCase();
