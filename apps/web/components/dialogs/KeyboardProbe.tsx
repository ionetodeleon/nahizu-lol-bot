'use client';

import { useEffect, useState } from 'react';
import {
  hotkeyStatus,
  startRawKeyProbe,
  type HotkeyStatus,
  type RawKey,
} from '@/lib/globalHotkeys';
import { isTauri } from '@/lib/tauri';

/**
 * Diagnóstico de las teclas globales (solo en la app de escritorio): versión, si la app está elevada, si el gancho de teclado se instaló (o el error de
 * Windows) y «Probar teclado», que muestra EN VIVO la última tecla cruda que ve el gancho, sea o no un atajo. Si al apretar teclas no aparece nada,
 * el gancho no recibe nada (por ejemplo, el foco está en una ventana elevada y Nahizu no). Nada se guarda ni se anota.
 */
export function KeyboardProbe() {
  const [status, setStatus] = useState<HotkeyStatus | null>(null);
  const [on, setOn] = useState(false);
  const [last, setLast] = useState<RawKey | null>(null);
  const [count, setCount] = useState(0);
  const [viaHook, setViaHook] = useState(0);
  const [viaPoll, setViaPoll] = useState(0);

  useEffect(() => {
    let alive = true;
    const read = () => void hotkeyStatus().then((s) => alive && setStatus(s));
    read();
    const t = setInterval(read, 2000);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, []);

  useEffect(() => {
    if (!on) return;
    let stop: (() => void) | null = null;
    let cancelled = false;
    void startRawKeyProbe((k) => {
      if (k.source === 'sondeo') setViaPoll((c) => c + 1);
      else {
        setLast(k);
        setViaHook((c) => c + 1);
      }
      setCount((c) => c + 1);
    }).then((off) => {
      if (cancelled) off();
      else stop = off;
    });
    // Rust la apaga sola a los 60 s: la pantalla también.
    const timer = setTimeout(() => setOn(false), 60_000);
    return () => {
      cancelled = true;
      clearTimeout(timer);
      stop?.();
    };
  }, [on]);

  if (!isTauri() || !status) return null;
  return (
    <div
      className="flex flex-col gap-1 rounded-md border border-line p-2"
      data-testid="keyboard-probe"
    >
      <p className="text-xs text-dim" data-testid="hotkeys-engine">
        Nahizu v{status.version} ·{' '}
        {status.elevated ? 'ejecutándose como administrador' : 'sin permisos de administrador'} ·
        gancho de teclado:{' '}
        {status.hookOk ? (
          <span className="text-ok">instalado</span>
        ) : (
          <span className="text-bad" data-testid="hook-error">
            ERROR{status.hookError ? ` · ${status.hookError}` : ''} (se usa el sondeo del teclado)
          </span>
        )}{' '}
        · teclas vistas: {status.seen}
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          className="rounded-md border border-line px-2 py-1 text-xs hover:border-accent"
          onClick={() => {
            setLast(null);
            setCount(0);
            setViaHook(0);
            setViaPoll(0);
            setOn((v) => !v);
          }}
          data-testid="probe-toggle"
        >
          {on ? 'Dejar de probar' : 'Probar teclado'}
        </button>
        {on && (
          <span className="num text-xs" data-testid="probe-last" aria-live="polite">
            {last
              ? `Última tecla (gancho): ${last.code} ${last.down ? '↓' : '↑'}${last.injected ? ' (la generó un programa)' : ''} · ${viaHook} vistas`
              : `Apretá cualquier tecla… (gancho: ${viaHook} · sondeo: ${viaPoll})`}
          </span>
        )}
      </div>
      {on && viaPoll > 0 && viaHook === 0 && (
        <p className="text-xs text-accent" data-testid="probe-diagnosis">
          El gancho de Windows no te está pasando teclas, pero el sondeo del teclado sí las ve: tus
          atajos andan igual (puede notarse un retraso de unos 40 ms).
        </p>
      )}
      {on && viaHook > 0 && (
        <p className="text-xs text-ok" data-testid="probe-diagnosis">
          El gancho recibe tus teclas.
        </p>
      )}
    </div>
  );
}
