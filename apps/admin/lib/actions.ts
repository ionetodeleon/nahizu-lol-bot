'use server';

import { revalidatePath, revalidateTag } from 'next/cache';
import { requireAdmin } from './auth';
import {
  actCreateInvite,
  actDeleteTicket,
  actDispatch,
  actEditQuota,
  actKillSwitch,
  actMinVersion,
  actRevokeInvite,
  actTicket,
  type ActionResult,
} from './actions-core';
import { env } from './env';
import { dispatch } from './github';
import { getKV } from './kv';

const s = (f: FormData, k: string): string => String(f.get(k) ?? '');
const yes = (f: FormData): boolean => s(f, 'confirmed') === 'yes';
const done = (path: string, r: ActionResult): ActionResult => {
  revalidatePath(path);
  if (path === '/meta' || path === '/releases') revalidateTag('gh'); // que la lista de corridas muestre la que se acaba de lanzar
  return r;
};

export async function createInviteAction(_p: ActionResult | null, f: FormData) {
  const who = await requireAdmin();
  return done(
    '/codigos',
    await actCreateInvite(getKV(), who, {
      name: s(f, 'name'),
      maxUses: s(f, 'maxUses'),
      llmPerDay: s(f, 'llmPerDay'),
      riotPerMin: s(f, 'riotPerMin'),
      days: s(f, 'days'),
    }),
  );
}
export async function revokeInviteAction(f: FormData) {
  const who = await requireAdmin();
  done('/codigos', await actRevokeInvite(getKV(), who, s(f, 'code'), yes(f)));
}
export async function editQuotaAction(f: FormData) {
  const who = await requireAdmin();
  done(
    '/codigos',
    await actEditQuota(getKV(), who, s(f, 'code'), {
      llmPerDay: s(f, 'llmPerDay'),
      riotPerMin: s(f, 'riotPerMin'),
    }),
  );
}
export async function killSwitchAction(f: FormData) {
  const who = await requireAdmin();
  done('/proxy', await actKillSwitch(getKV(), who, s(f, 'disabled') === 'yes', yes(f)));
}
export async function minVersionAction(f: FormData) {
  const who = await requireAdmin();
  done('/releases', await actMinVersion(getKV(), who, s(f, 'version'), yes(f)));
}
export async function ticketAction(f: FormData) {
  const who = await requireAdmin();
  done(
    '/feedback',
    await actTicket(getKV(), who, s(f, 'id'), { status: s(f, 'status'), note: s(f, 'note') }),
  );
}
export async function deleteTicketAction(f: FormData) {
  const who = await requireAdmin();
  done('/feedback', await actDeleteTicket(getKV(), who, s(f, 'id'), yes(f)));
}
export async function metaRunAction(f: FormData) {
  const who = await requireAdmin();
  const minutes = String(Math.min(350, Math.max(1, Number(s(f, 'minutes')) || 30)));
  const publish = s(f, 'publish') === 'yes';
  const inputs = { minutes, publish: String(publish) };
  done(
    '/meta',
    await actDispatch(
      getKV(),
      who,
      publish ? 'meta.publish' : 'meta.run',
      inputs,
      () => dispatch('meta.yml', inputs, env.repo),
      yes(f),
    ),
  );
}
export async function releaseAction(f: FormData) {
  const who = await requireAdmin();
  const tag = s(f, 'tag').trim();
  if (!/^v\d+\.\d+\.\d+$/.test(tag)) return;
  const inputs = { tag };
  done(
    '/releases',
    await actDispatch(
      getKV(),
      who,
      'release',
      inputs,
      () => dispatch('release.yml', inputs, env.repo),
      yes(f),
    ),
  );
}
