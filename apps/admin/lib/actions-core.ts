/**
 * Acciones del panel (mutaciones). Cada una exige `confirmed` cuando es destructiva y deja un registro en la auditoría
 * (quién, qué, cuándo). Sin Next: se prueba con Redis en memoria.
 */
import { audit } from '../../proxy/src/audit.js';
import { writeControl } from '../../proxy/src/control.js';
import {
  deleteTicket,
  FEEDBACK_STATES,
  updateTicket,
  type FeedbackState,
} from '../../proxy/src/feedback.js';
import {
  createInvite,
  findInvite,
  getInvite,
  keys,
  revokeInvite,
} from '../../proxy/src/invites.js';
import type { KV } from '../../proxy/src/kv.js';

export type ActionResult = { ok: true; message: string } | { ok: false; message: string };
const fail = (message: string): ActionResult => ({ ok: false, message });
const NEEDS_CONFIRM = fail('Falta la confirmación.');

const intOrUndef = (v: unknown): number | undefined => {
  if (v === '' || v === null || v === undefined) return undefined;
  const n = Number(v);
  return Number.isInteger(n) && n >= 0 ? n : undefined;
};
const VERSION = /^\d+\.\d+\.\d+$/;

export async function actCreateInvite(
  kv: KV,
  who: string,
  f: { name: string; maxUses?: unknown; llmPerDay?: unknown; riotPerMin?: unknown; days?: unknown },
  now = Date.now(),
): Promise<ActionResult & { code?: string }> {
  const name = f.name.trim();
  if (!name) return fail('Poné un nombre.');
  const days = intOrUndef(f.days);
  const inv = await createInvite(
    kv,
    {
      name,
      ...(intOrUndef(f.maxUses) ? { maxUses: intOrUndef(f.maxUses)! } : {}),
      ...(intOrUndef(f.llmPerDay) !== undefined ? { llmPerDay: intOrUndef(f.llmPerDay)! } : {}),
      ...(intOrUndef(f.riotPerMin) !== undefined ? { riotPerMin: intOrUndef(f.riotPerMin)! } : {}),
      expiresAt: days ? now + days * 86_400_000 : null,
    },
    now,
  );
  await audit(kv, { at: now, who, action: 'invite.create', detail: `${inv.name} (${inv.code})` });
  return { ok: true, message: `Código creado: ${inv.code}`, code: inv.code };
}

export async function actRevokeInvite(
  kv: KV,
  who: string,
  code: string,
  confirmed: boolean,
  now = Date.now(),
): Promise<ActionResult> {
  if (!confirmed) return NEEDS_CONFIRM;
  const inv = await findInvite(kv, code);
  if (!inv) return fail('No encontré ese código.');
  await revokeInvite(kv, inv.code);
  await audit(kv, { at: now, who, action: 'invite.revoke', detail: `${inv.name} (${inv.code})` });
  return { ok: true, message: `Revocado: ${inv.name}` };
}

/** Edita las cuotas de un código (vacío = vuelve a las del proxy). */
export async function actEditQuota(
  kv: KV,
  who: string,
  code: string,
  f: { llmPerDay?: unknown; riotPerMin?: unknown },
  now = Date.now(),
): Promise<ActionResult> {
  const inv = await getInvite(kv, code);
  if (!inv) return fail('No encontré ese código.');
  const next = { ...inv };
  const llm = intOrUndef(f.llmPerDay);
  const riot = intOrUndef(f.riotPerMin);
  if (llm === undefined) delete next.llmPerDay;
  else next.llmPerDay = llm;
  if (riot === undefined) delete next.riotPerMin;
  else next.riotPerMin = riot;
  await kv.set(keys.ik(code), JSON.stringify(next));
  await audit(kv, {
    at: now,
    who,
    action: 'invite.quota',
    detail: `${inv.name}: IA/día ${llm ?? 'por defecto'}, Riot/min ${riot ?? 'por defecto'}`,
  });
  return { ok: true, message: 'Cuotas guardadas.' };
}

export async function actKillSwitch(
  kv: KV,
  who: string,
  disabled: boolean,
  confirmed: boolean,
  now = Date.now(),
): Promise<ActionResult> {
  if (!confirmed) return NEEDS_CONFIRM;
  await writeControl(kv, { disabled }, now);
  await audit(kv, {
    at: now,
    who,
    action: disabled ? 'proxy.disable' : 'proxy.enable',
    detail: disabled ? 'Kill switch ACTIVADO' : 'Kill switch apagado',
  });
  return { ok: true, message: disabled ? 'Proxy apagado: todo responde 503.' : 'Proxy encendido.' };
}

/** Versión mínima obligatoria (vacío = sin mínimo). Subirla bloquea las apps más viejas: pide confirmación. */
export async function actMinVersion(
  kv: KV,
  who: string,
  version: string,
  confirmed: boolean,
  now = Date.now(),
): Promise<ActionResult> {
  if (!confirmed) return NEEDS_CONFIRM;
  const v = version.trim();
  if (v && !VERSION.test(v)) return fail('La versión tiene que ser como 0.8.1.');
  await writeControl(kv, { minVersion: v || null }, now);
  await audit(kv, { at: now, who, action: 'release.minVersion', detail: v || '(sin mínimo)' });
  return { ok: true, message: v ? `Mínima: ${v}` : 'Sin versión mínima.' };
}

export async function actTicket(
  kv: KV,
  who: string,
  id: string,
  f: { status?: string; note?: string },
  now = Date.now(),
): Promise<ActionResult> {
  const status = FEEDBACK_STATES.includes(f.status as FeedbackState)
    ? (f.status as FeedbackState)
    : undefined;
  const t = await updateTicket(kv, id, {
    ...(status ? { status } : {}),
    ...(f.note !== undefined ? { note: f.note.slice(0, 500) } : {}),
  });
  if (!t) return fail('El ticket ya no existe.');
  await audit(kv, { at: now, who, action: 'feedback.update', detail: `${id} → ${t.status}` });
  return { ok: true, message: 'Ticket actualizado.' };
}

export async function actDeleteTicket(
  kv: KV,
  who: string,
  id: string,
  confirmed: boolean,
  now = Date.now(),
): Promise<ActionResult> {
  if (!confirmed) return NEEDS_CONFIRM;
  await deleteTicket(kv, id);
  await audit(kv, { at: now, who, action: 'feedback.delete', detail: id });
  return { ok: true, message: 'Ticket borrado.' };
}

/** Lanzar un workflow de GitHub (meta o release): se registra quién lo pidió. */
export async function actDispatch(
  kv: KV,
  who: string,
  what: 'meta.run' | 'meta.publish' | 'release',
  inputs: Record<string, string>,
  send: () => Promise<boolean>,
  confirmed: boolean,
  now = Date.now(),
): Promise<ActionResult> {
  if (!confirmed) return NEEDS_CONFIRM;
  const ok = await send().catch(() => false);
  await audit(kv, {
    at: now,
    who,
    action: `dispatch.${what}`,
    detail: `${JSON.stringify(inputs)} → ${ok ? 'aceptado' : 'RECHAZADO'}`,
  });
  return ok
    ? { ok: true, message: 'Lanzado en GitHub Actions.' }
    : fail('GitHub no aceptó el pedido (¿falta GITHUB_TOKEN con permiso de Actions?).');
}
