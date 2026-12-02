'use client';

import { useState } from 'react';

/** Primer arranque del instalador: se pega el código de invitación UNA vez y listo. */
export function Welcome({
  onRedeem,
}: {
  onRedeem: (code: string) => Promise<{ ok: boolean; message?: string }>;
}) {
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy || code.trim().length < 6) return;
    setBusy(true);
    setError(null);
    const r = await onRedeem(code);
    if (!r.ok) setError(r.message ?? 'Código inválido o ya usado');
    setBusy(false);
  };

  return (
    <main className="flex min-h-screen items-center justify-center p-4" data-testid="welcome">
      <form
        onSubmit={submit}
        className="flex w-full max-w-md flex-col gap-5 rounded-2xl border border-line bg-panel p-6 sm:p-8"
      >
        <img src="/logo-horizontal.svg" alt="Nahizu Sensei" className="h-14 w-auto self-start" />
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Bienvenido a Nahizu Sensei</h1>
          <p className="mt-1 text-dim">Pegá tu código de invitación</p>
        </div>
        <label className="flex flex-col gap-1.5 text-sm">
          <span className="sr-only">Código de invitación</span>
          <input
            value={code}
            onChange={(e) => setCode(e.target.value.toUpperCase())}
            placeholder="NAHIZU-XXXX-XXXX"
            autoFocus
            autoComplete="off"
            spellCheck={false}
            className="num rounded-lg border border-line bg-bg px-4 py-3 text-center text-lg tracking-widest text-ink placeholder:text-dim/60"
            data-testid="welcome-code"
          />
        </label>
        {error && (
          <p className="text-sm text-bad" role="alert" data-testid="welcome-error">
            ✕ {error}
          </p>
        )}
        <button
          type="submit"
          disabled={busy || code.trim().length < 6}
          className="rounded-lg bg-accent px-5 py-3 font-semibold text-bg hover:opacity-90 disabled:opacity-50"
          data-testid="welcome-enter"
        >
          {busy ? 'Entrando…' : 'Entrar'}
        </button>
        <p className="text-sm text-dim">¿No tenés código? Pedíselo a quien te pasó la app.</p>
      </form>
    </main>
  );
}
