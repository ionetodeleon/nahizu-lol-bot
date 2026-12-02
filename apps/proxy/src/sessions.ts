import crypto from 'node:crypto';
import { getInvite, isActive, keys, normalizeCode, type Invite } from './invites.js';
import type { KV } from './kv.js';

const sha = (s: string) => crypto.createHash('sha256').update(s).digest('hex');
const SESSION_TTL = 400 * 24 * 3600; // un año largo: la sesión no se vuelve a pedir

export interface Session {
  code: string;
  installId: string;
  createdAt: number;
}

export type Redeem =
  | { ok: true; token: string; name: string }
  /** Mensaje único a propósito: no se distingue entre "no existe", "ya usado" y "vencido". */
  | { ok: false };

/**
 * Canjea un código por un token de sesión. Cada INSTALACIÓN (`installId`, lo genera la app una vez) ocupa un lugar del código;
 * la misma instalación puede volver a canjear (por ejemplo tras reinstalar la app en la misma PC con el mismo id) sin gastar otro.
 */
export async function redeem(
  kv: KV,
  codeInput: string,
  installId: string,
  now = Date.now(),
): Promise<Redeem> {
  const code = normalizeCode(codeInput);
  if (!code || !/^[\w-]{8,64}$/.test(installId)) return { ok: false };
  const invite = await getInvite(kv, code);
  if (!invite || !isActive(invite, now)) return { ok: false };
  const installs = await kv.smembers(keys.installsKey(code));
  if (!installs.includes(installId)) {
    if (installs.length >= invite.maxUses) return { ok: false };
    await kv.sadd(keys.installsKey(code), installId);
    await kv.set(`invite:${code}:first`, String(now));
  }
  const token = `nzs_${crypto.randomBytes(32).toString('base64url')}`;
  const hash = sha(token);
  const session: Session = { code, installId, createdAt: now };
  await kv.set(`session:${hash}`, JSON.stringify(session), SESSION_TTL);
  await kv.sadd(keys.sessionsKey(code), hash);
  return { ok: true, token, name: invite.name };
}

export interface Verified {
  session: Session;
  invite: Invite;
}

/** `null` si el token no existe, la sesión se revocó o el código venció. */
export async function verifyToken(
  kv: KV,
  token: string,
  now = Date.now(),
): Promise<Verified | null> {
  if (!/^nzs_[\w-]{20,80}$/.test(token)) return null;
  const raw = await kv.get(`session:${sha(token)}`);
  if (!raw) return null;
  let session: Session;
  try {
    session = JSON.parse(raw) as Session;
  } catch {
    return null;
  }
  const invite = await getInvite(kv, session.code);
  if (!invite || !isActive(invite, now)) return null;
  return { session, invite };
}

export const bearer = (req: Request): string => {
  const h = req.headers.get('authorization') ?? '';
  return /^Bearer\s+(\S+)$/i.exec(h)?.[1] ?? '';
};
