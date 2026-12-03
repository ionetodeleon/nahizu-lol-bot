'use client';

import { useActionState } from 'react';
import { SubmitButton } from '@/components/SubmitButton';
import { createInviteAction } from '@/lib/actions';
import type { ActionResult } from '@/lib/actions-core';

const input = 'rounded-lg border border-line bg-raised px-3 py-1.5 text-sm';

export function CreateInvite() {
  const [r, act] = useActionState<ActionResult | null, FormData>(createInviteAction, null);
  return (
    <form action={act} className="flex flex-wrap items-end gap-3">
      <label className="flex flex-col gap-1 text-xs text-dim">
        Nombre
        <input name="name" required maxLength={60} className={input} placeholder="Juan" />
      </label>
      <label className="flex flex-col gap-1 text-xs text-dim">
        Instalaciones
        <input name="maxUses" type="number" min={1} defaultValue={1} className={`${input} w-24`} />
      </label>
      <label className="flex flex-col gap-1 text-xs text-dim">
        IA por día
        <input
          name="llmPerDay"
          type="number"
          min={0}
          className={`${input} w-24`}
          placeholder="por defecto"
        />
      </label>
      <label className="flex flex-col gap-1 text-xs text-dim">
        Riot por min
        <input
          name="riotPerMin"
          type="number"
          min={0}
          className={`${input} w-24`}
          placeholder="por defecto"
        />
      </label>
      <label className="flex flex-col gap-1 text-xs text-dim">
        Vence en (días)
        <input name="days" type="number" min={1} className={`${input} w-24`} placeholder="nunca" />
      </label>
      <SubmitButton
        className="rounded-lg bg-accent px-4 py-1.5 text-sm font-semibold text-bg"
        pendingText="Creando…"
      >
        Crear código
      </SubmitButton>
      {r && (
        <p role="status" className={`w-full text-sm ${r.ok ? 'text-ok' : 'text-bad'}`}>
          {r.message}
        </p>
      )}
    </form>
  );
}
