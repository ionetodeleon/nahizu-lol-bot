import { z } from 'zod';
import type { KV } from './kv.js';

export const FEEDBACK_STATES = ['abierto', 'en curso', 'resuelto'] as const;
export type FeedbackState = (typeof FEEDBACK_STATES)[number];

export const FeedbackBody = z
  .object({
    text: z.string().trim().min(3).max(2000),
    category: z.enum(['bug', 'idea', 'otro']).default('bug'),
    /** Captura opcional: imagen reducida en base64 (`data:image/jpeg;base64,…`). */
    screenshot: z
      .string()
      .max(400_000)
      .regex(/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/)
      .optional(),
    /** Estado de la app (versión, fase, modo, conexiones): JSON de texto, sin datos personales. */
    state: z.string().max(8_000).optional(),
    log: z.string().max(20_000).optional(),
    appVersion: z.string().max(20).optional(),
  })
  .strict();
export type FeedbackBody = z.infer<typeof FeedbackBody>;

export interface Ticket extends Omit<FeedbackBody, 'screenshot'> {
  id: string;
  at: number;
  status: FeedbackState;
  /** Nombre del código de invitación (para saber quién lo mandó). */
  from: string;
  hasScreenshot: boolean;
  note?: string;
}

const INDEX = 'feedback:ids';
const tk = (id: string) => `feedback:${id}`;
const sk = (id: string) => `feedback:${id}:shot`;
const FB_TTL = 180 * 86_400;

export async function createTicket(
  kv: KV,
  body: FeedbackBody,
  from: string,
  now = Date.now(),
): Promise<Ticket> {
  const id = `${now.toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  const { screenshot, ...rest } = body;
  const t: Ticket = { ...rest, id, at: now, status: 'abierto', from, hasScreenshot: !!screenshot };
  await kv.set(tk(id), JSON.stringify(t), FB_TTL);
  if (screenshot) await kv.set(sk(id), screenshot, FB_TTL);
  await kv.sadd(INDEX, id);
  return t;
}

export async function listTickets(kv: KV): Promise<Ticket[]> {
  const ids = await kv.smembers(INDEX);
  const raws = await kv.mget(ids.map(tk));
  const out: Ticket[] = [];
  for (const [i, raw] of raws.entries()) {
    if (!raw) {
      await kv.srem(INDEX, ids[i]!); // venció
      continue;
    }
    try {
      out.push(JSON.parse(raw) as Ticket);
    } catch {
      /* roto: se ignora */
    }
  }
  return out.sort((a, b) => b.at - a.at);
}

export const getScreenshot = (kv: KV, id: string): Promise<string | null> => kv.get(sk(id));

export async function updateTicket(
  kv: KV,
  id: string,
  patch: { status?: FeedbackState; note?: string },
): Promise<Ticket | null> {
  const raw = await kv.get(tk(id));
  if (!raw) return null;
  const t = { ...(JSON.parse(raw) as Ticket), ...patch };
  await kv.set(tk(id), JSON.stringify(t), FB_TTL);
  return t;
}

export async function deleteTicket(kv: KV, id: string): Promise<void> {
  await kv.del(tk(id), sk(id));
  await kv.srem(INDEX, id);
}
