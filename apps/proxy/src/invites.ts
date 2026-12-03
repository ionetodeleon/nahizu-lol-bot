import crypto from 'node:crypto';
import type { KV } from './kv.js';

/** Sin caracteres confusos: ni 0/O ni 1/I (ni L). */
export const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const group = (n: number) =>
  Array.from({ length: n }, () => CODE_ALPHABET[crypto.randomInt(CODE_ALPHABET.length)]).join('');

/** `NAHIZU-XXXX-XXXX` */
export const generateCode = (): string => `NAHIZU-${group(4)}-${group(4)}`;

/** Acepta el código con minúsculas, espacios o sin guiones ("nahizu k7m2 9xq4") y lo deja en su forma canónica. */
export function normalizeCode(input: string): string | null {
  const raw = input.toUpperCase().replace(/[^A-Z0-9]/g, '');
  const body = raw.startsWith('NAHIZU') ? raw.slice(6) : raw;
  if (body.length !== 8 || ![...body].every((c) => CODE_ALPHABET.includes(c))) return null;
  return `NAHIZU-${body.slice(0, 4)}-${body.slice(4)}`;
}

export interface Invite {
  code: string;
  /** Para quién es ("Juan"). */
  name: string;
  createdAt: number;
  /** Cuántas instalaciones distintas pueden usarlo (por defecto 1). */
  maxUses: number;
  expiresAt: number | null;
  revoked: boolean;
  /** Cuotas propias de este código (si no, valen las del proxy). */
  llmPerDay?: number;
  riotPerMin?: number;
}

const INVITES = 'invites';
const ik = (code: string) => `invite:${code}`;
const installsKey = (code: string) => `invite:${code}:installs`;
const sessionsKey = (code: string) => `invite:${code}:sessions`;

export async function createInvite(
  kv: KV,
  o: {
    name: string;
    maxUses?: number;
    expiresAt?: number | null;
    llmPerDay?: number;
    riotPerMin?: number;
  },
  now = Date.now(),
): Promise<Invite> {
  let code = generateCode();
  while (await kv.get(ik(code))) code = generateCode();
  const invite: Invite = {
    code,
    name: o.name.trim().slice(0, 60) || 'Sin nombre',
    createdAt: now,
    maxUses: Math.max(1, o.maxUses ?? 1),
    expiresAt: o.expiresAt ?? null,
    revoked: false,
    ...(o.llmPerDay !== undefined ? { llmPerDay: o.llmPerDay } : {}),
    ...(o.riotPerMin !== undefined ? { riotPerMin: o.riotPerMin } : {}),
  };
  await kv.set(ik(code), JSON.stringify(invite));
  await kv.sadd(INVITES, code);
  return invite;
}

export async function getInvite(kv: KV, code: string): Promise<Invite | null> {
  const raw = await kv.get(ik(code));
  if (!raw) return null;
  try {
    return JSON.parse(raw) as Invite;
  } catch {
    return null;
  }
}

export const isActive = (i: Invite, now = Date.now()): boolean =>
  !i.revoked && (i.expiresAt === null || i.expiresAt > now);

export async function allInvites(kv: KV): Promise<Invite[]> {
  const codes = await kv.smembers(INVITES);
  const raws = await kv.mget(codes.map(ik));
  const out: Invite[] = [];
  for (const raw of raws) {
    if (!raw) continue;
    try {
      out.push(JSON.parse(raw) as Invite);
    } catch {
      /* roto: se ignora */
    }
  }
  return out.sort((a, b) => a.createdAt - b.createdAt);
}

/** Busca por código o por nombre (sin distinguir mayúsculas). */
export async function findInvite(kv: KV, codeOrName: string): Promise<Invite | null> {
  const code = normalizeCode(codeOrName);
  if (code) {
    const i = await getInvite(kv, code);
    if (i) return i;
  }
  const byName = (await allInvites(kv)).filter(
    (i) => i.name.toLowerCase() === codeOrName.trim().toLowerCase(),
  );
  return byName.length === 1 ? byName[0]! : null;
}

/** Revocar invalida el código y todas sus sesiones: la próxima vez que la app pida algo, el proxy la rechaza. */
export async function revokeInvite(kv: KV, code: string): Promise<boolean> {
  const i = await getInvite(kv, code);
  if (!i) return false;
  await kv.set(ik(code), JSON.stringify({ ...i, revoked: true }));
  for (const h of await kv.smembers(sessionsKey(code))) await kv.del(`session:${h}`);
  await kv.del(sessionsKey(code));
  return true;
}

export const keys = { installsKey, sessionsKey, ik };
