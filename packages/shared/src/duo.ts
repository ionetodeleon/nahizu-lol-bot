import { z } from 'zod';

/**
 * Modo dúo: cada app publica un RESUMEN a su compañero por un canal de datos WebRTC (de a dos, sin server propio). Solo viaja lo que está acá: nunca
 * keys, nunca datos crudos de la API de Riot. Todo mensaje se valida con estos esquemas (estrictos: un campo de más se rechaza).
 */
export const DUO_VERSION = 1;

/** Estado de la ventana de poder (el mismo que muestra la tarjeta). */
export const DuoWindow = z.enum(['trade', 'even', 'safe']);

export const DuoState = z
  .object({
    /** ¿Está en partida? */
    inGame: z.boolean(),
    champion: z.string().max(40).nullable(),
    role: z.string().max(12).nullable(),
    level: z.number().int().min(1).max(18).nullable(),
    /** Próximo ítem recomendado (nombre es_MX). */
    nextItem: z.string().max(60).nullable(),
    window: DuoWindow.nullable(),
    /** Runas (nombres cortos): clave y secundaria. */
    runes: z.array(z.string().max(40)).max(6),
    /** Hash del Riot ID propio y de los 10 jugadores de la partida actual: sirven para saber si están en la MISMA partida sin mostrar nombres. */
    me: z.string().length(16).nullable(),
    players: z.array(z.string().length(16)).max(10),
  })
  .strict();
export type DuoState = z.infer<typeof DuoState>;

export const DuoMessage = z.discriminatedUnion('t', [
  z
    .object({
      t: z.literal('hello'),
      v: z.literal(DUO_VERSION),
      name: z.string().max(30).optional(),
    })
    .strict(),
  z.object({ t: z.literal('state'), state: DuoState }).strict(),
  z.object({ t: z.literal('bye') }).strict(),
]);
export type DuoMessage = z.infer<typeof DuoMessage>;

/** Interpreta un mensaje recibido (JSON como texto); `null` si no es válido (se ignora). Tope de tamaño para no aceptar cualquier cosa. */
export function parseDuoMessage(raw: unknown): DuoMessage | null {
  if (typeof raw !== 'string' || raw.length > 4000) return null;
  try {
    const r = DuoMessage.safeParse(JSON.parse(raw));
    return r.success ? r.data : null;
  } catch {
    return null;
  }
}

/** Hash corto (16 hex) de un Riot ID normalizado: así se compara «¿estamos en la misma partida?» sin mandar nombres. */
export async function idHash(riotId: string): Promise<string> {
  const norm = riotId.trim().toLowerCase();
  const buf = await globalThis.crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(`nahizu-duo:${norm}`),
  );
  return [...new Uint8Array(buf)]
    .slice(0, 8)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

/** ¿El compañero está en MI partida? Los dos tienen que figurar entre los jugadores del otro. */
export function sameGame(mine: DuoState, theirs: DuoState): boolean {
  if (!mine.inGame || !theirs.inGame || !mine.me || !theirs.me) return false;
  return mine.players.includes(theirs.me) && theirs.players.includes(mine.me);
}

// ───────── señalización (copiar y pegar)

export const Signal = z
  .object({ t: z.enum(['offer', 'answer']), sdp: z.string().min(20).max(20_000) })
  .strict();
export type Signal = z.infer<typeof Signal>;
const PREFIX = 'NHZ1.';

const toB64 = (u: Uint8Array) =>
  btoa(String.fromCharCode(...u))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
const fromB64 = (s: string) =>
  Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

async function pipe(
  data: Uint8Array,
  stream: CompressionStream | DecompressionStream,
): Promise<Uint8Array> {
  const out = new Response(
    new Blob([data.slice().buffer as ArrayBuffer]).stream().pipeThrough(stream),
  );
  return new Uint8Array(await out.arrayBuffer());
}

/** Empaqueta una oferta/respuesta WebRTC como un texto corto para copiar y pegar (`NHZ1.…`). */
export async function packSignal(s: Signal): Promise<string> {
  return (
    PREFIX +
    toB64(
      await pipe(
        new TextEncoder().encode(JSON.stringify(Signal.parse(s))),
        new CompressionStream('deflate'),
      ),
    )
  );
}

/** Lo inverso; `null` si el texto está incompleto, cortado o no es de Nahizu Sensei. */
export async function unpackSignal(text: string): Promise<Signal | null> {
  const t = text.trim();
  if (!t.startsWith(PREFIX)) return null;
  try {
    const json = new TextDecoder().decode(
      await pipe(fromB64(t.slice(PREFIX.length)), new DecompressionStream('deflate')),
    );
    const r = Signal.safeParse(JSON.parse(json));
    return r.success ? r.data : null;
  } catch {
    return null;
  }
}

/** Código de 6 caracteres para VERIFICAR que los dos se emparejaron entre sí (sale de la oferta; tiene que verse igual en las dos pantallas). */
export async function verifyCode(offerSdp: string): Promise<string> {
  const buf = await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(offerSdp));
  const ALPHA = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // sin 0/O/1/I
  return [...new Uint8Array(buf)]
    .slice(0, 6)
    .map((b) => ALPHA[b % ALPHA.length])
    .join('');
}

/**
 * Señalización: cómo se pasan la oferta y la respuesta. Hoy es manual (copiar y pegar, sin server). Un relay opcional (por ejemplo una función en
 * Vercel que guarde la oferta bajo un código de 6 caracteres durante unos minutos) implementa esta misma interfaz: ver docs/DUO.md.
 */
export interface Signaling {
  /** Publica mi oferta y devuelve lo que hay que compartir con el otro (el texto, o un código corto en un relay). */
  share(offer: string): Promise<string>;
  /** A partir de lo que compartió el otro, la oferta. */
  receive(shared: string): Promise<string | null>;
}
