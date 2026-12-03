'use client';

import { useCallback, useEffect, useState } from 'react';
import { SERVER_URL } from '@/lib/config';

interface Step {
  id: string;
  name: string;
  ok: boolean;
  detail: string;
  action?: string;
  ms: number;
}
interface Diag {
  mode: 'proxy' | 'local';
  proxyUrl: string;
  appVersion: string | null;
  signedIn: boolean;
  name: string | null;
  lastRiotError: { at: number; message: string } | null;
  lastProxyError: { at: number; message: string } | null;
  lastCheck: { at: number; steps: Step[] } | null;
  calls: Array<{
    at: number;
    method: string;
    route: string;
    status: number | null;
    ms: number;
    error?: string;
  }>;
  logDir: string | null;
  connections: Record<string, string> | null;
}

const hora = (t: number) => new Date(t).toLocaleTimeString('es-MX');

/** Configuración → Diagnóstico: qué está pasando con el servidor de acceso, tu código, Riot y la IA, y botones para probar y abrir los logs. */
export function DiagnosticsSection() {
  const [d, setD] = useState<Diag | null>(null);
  const [steps, setSteps] = useState<Step[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const r = await fetch(`${SERVER_URL}/api/diagnostics`);
      if (r.ok) setD((await r.json()) as Diag);
    } catch {
      /* sin server */
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  const test = async () => {
    setBusy(true);
    setMsg(null);
    try {
      const r = await fetch(`${SERVER_URL}/api/diagnostics/test`, { method: 'POST' });
      const b = (await r.json()) as { steps: Step[]; message?: string };
      setSteps(b.steps);
      if (b.message) setMsg(b.message);
    } catch {
      setMsg('No pude hablar con la app local.');
    }
    setBusy(false);
    void load();
  };
  const openLogs = async () => {
    setMsg(null);
    try {
      const r = await fetch(`${SERVER_URL}/api/diagnostics/open-logs`, { method: 'POST' });
      const b = (await r.json()) as { ok: boolean; message?: string; dir?: string };
      if (!b.ok)
        setMsg(`${b.message ?? 'No pude abrir la carpeta.'}${b.dir ? ` Está en: ${b.dir}` : ''}`);
    } catch {
      setMsg('No pude abrir la carpeta de logs.');
    }
  };

  const shown = steps ?? d?.lastCheck?.steps ?? [];
  const row = (k: string, v: string) => (
    <div className="flex flex-wrap justify-between gap-x-4">
      <dt className="text-dim">{k}</dt>
      <dd className="num break-all text-right">{v}</dd>
    </div>
  );

  return (
    <section
      className="flex flex-col gap-3 rounded-xl border border-line bg-raised/40 p-4"
      data-testid="diagnostics"
    >
      <h3 className="font-semibold">Diagnóstico</h3>
      <dl className="flex flex-col gap-1 text-sm">
        {row(
          'Servidor de acceso',
          d?.mode === 'proxy' ? d.proxyUrl : 'No se usa (desarrollo con tus keys)',
        )}
        {row(
          'Tu código',
          d?.mode === 'proxy'
            ? d.signedIn
              ? `activo (${d.name ?? 'invitado'})`
              : 'sin sesión'
            : '—',
        )}
        {row('Versión de la app', d?.appVersion ?? 'desarrollo')}
        {row(
          'Último error de Riot',
          d?.lastRiotError ? `${d.lastRiotError.message} (${hora(d.lastRiotError.at)})` : 'ninguno',
        )}
        {row(
          'Último error del servidor de acceso',
          d?.lastProxyError
            ? `${d.lastProxyError.message} (${hora(d.lastProxyError.at)})`
            : 'ninguno',
        )}
      </dl>
      {shown.length > 0 && (
        <ul className="flex flex-col gap-1 text-sm" data-testid="diag-steps">
          {shown.map((s) => (
            <li key={s.id} className={s.ok ? 'text-ok' : 'text-bad'}>
              {s.ok ? '✓' : '✕'} <span className="font-semibold">{s.name}:</span> {s.detail}
              {s.ms > 0 && <span className="text-dim"> · {s.ms} ms</span>}
              {!s.ok && s.action && <div className="ml-4 text-dim">→ {s.action}</div>}
            </li>
          ))}
        </ul>
      )}
      {msg && (
        <p className="text-sm text-accent" role="status">
          {msg}
        </p>
      )}
      {d && d.calls.length > 0 && (
        <details className="text-xs text-dim">
          <summary className="cursor-pointer">
            Últimos pedidos al servidor de acceso ({d.calls.length})
          </summary>
          <ul className="num mt-1 flex flex-col gap-0.5">
            {d.calls.map((c, i) => (
              <li key={i} className={c.status && c.status < 400 ? '' : 'text-bad'}>
                {hora(c.at)} {c.method} {c.route} → {c.status ?? 'sin respuesta'} ({c.ms} ms)
                {c.error ? ` · ${c.error}` : ''}
              </li>
            ))}
          </ul>
        </details>
      )}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => void test()}
          disabled={busy}
          className="rounded-lg border border-line px-4 py-2 font-semibold hover:border-accent hover:text-accent disabled:opacity-50"
          data-testid="diag-test"
        >
          {busy ? 'Probando…' : 'Probar conexión'}
        </button>
        <button
          type="button"
          onClick={() => void openLogs()}
          className="rounded-lg border border-line px-4 py-2 font-semibold hover:border-accent hover:text-accent"
          data-testid="open-logs"
        >
          Abrir carpeta de logs
        </button>
      </div>
    </section>
  );
}
