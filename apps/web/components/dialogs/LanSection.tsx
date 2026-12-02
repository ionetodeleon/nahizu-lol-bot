'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import qrcode from 'qrcode-generator';
import { SERVER_URL } from '@/lib/config';
import { putSettings } from '@/lib/putSettings';
import { ConfirmButton } from '@/components/ui/ConfirmButton';
import { useToast } from '@/components/ui/Toast';

interface LanInfo {
  enabled: boolean;
  running: boolean;
  ip: string | null;
  port: number;
  error: string | null;
  addresses: Array<{ name: string; ip: string }>;
  url: string | null;
}

/** QR como un SVG (sin imágenes externas). */
function Qr({ text }: { text: string }) {
  const svg = useMemo(() => {
    const qr = qrcode(0, 'M');
    qr.addData(text);
    qr.make();
    return qr.createSvgTag({ cellSize: 6, margin: 4, scalable: true });
  }, [text]);
  return (
    <div
      className="size-48 shrink-0 rounded-xl bg-white p-1 [&>svg]:size-full"
      role="img"
      aria-label="Código QR para abrir la app en el celular"
      data-testid="lan-qr"
      dangerouslySetInnerHTML={{ __html: svg }}
    />
  );
}

/** «Celular como segundo monitor»: activa el acceso desde la red local y muestra el QR. Apagado por defecto. */
export function LanSection({ enabled }: { enabled: boolean; ip?: string | null }) {
  const { toast } = useToast();
  const [info, setInfo] = useState<LanInfo | null>(null);
  const [on, setOn] = useState(enabled);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      setInfo((await (await fetch(`${SERVER_URL}/api/lan`)).json()) as LanInfo);
    } catch {
      setInfo(null);
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  const apply = async (patch: { lanAccess?: boolean; lanIp?: string | null }) => {
    setBusy(true);
    const err = await putSettings(patch);
    setBusy(false);
    if (err) return toast('error', err);
    // El server abre o cierra el puerto al guardar: se vuelve a leer el estado.
    setTimeout(() => void load(), 400);
  };

  return (
    <section
      className="flex flex-col gap-3 rounded-lg border border-line bg-raised p-3 text-sm"
      data-testid="lan-section"
    >
      <label className="flex items-start gap-3">
        <input
          type="checkbox"
          checked={on}
          disabled={busy}
          onChange={(e) => {
            setOn(e.target.checked);
            void apply({ lanAccess: e.target.checked });
          }}
          className="mt-0.5"
          data-testid="lan-toggle"
        />
        <span>
          <span className="font-semibold">Celular como segundo monitor</span>
          <span className="block text-xs text-dim">
            Abre la app desde el celular en el mismo Wi-Fi. Apagado por defecto; solo entra quien
            escanee el QR. Tus keys nunca salen de esta PC.
          </span>
        </span>
      </label>
      {on && info?.error && (
        <p className="text-bad" role="alert">
          ✕ {info.error}
        </p>
      )}
      {on && info?.running && info.url && (
        <div className="flex flex-wrap items-start gap-4">
          <Qr text={info.url} />
          <div className="flex min-w-48 flex-1 flex-col gap-2">
            <p>Escaneá el código con la cámara del celular (tiene que estar en el mismo Wi-Fi).</p>
            {info.addresses.length > 1 && (
              <label className="flex flex-col gap-1 text-xs text-dim">
                Red a usar
                <select
                  value={info.ip ?? ''}
                  onChange={(e) => void apply({ lanIp: e.target.value })}
                  className="rounded-lg border border-line bg-bg px-2 py-1.5 text-ink"
                  data-testid="lan-ip"
                >
                  {info.addresses.map((a) => (
                    <option key={a.ip} value={a.ip}>
                      {a.name} · {a.ip}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <p className="break-all text-xs text-dim" data-testid="lan-url">
              {info.url.replace(/\?t=.*/, '?t=…')}
            </p>
            <ConfirmButton
              label="Generar un código nuevo"
              confirmLabel="¿Seguro? Los celulares actuales pierden el acceso"
              className="self-start rounded-lg border border-line px-3 py-1.5 text-xs font-semibold hover:border-bad hover:text-bad"
              onConfirm={async () => {
                await fetch(`${SERVER_URL}/api/lan/rotate`, { method: 'POST' });
                toast('ok', 'Código nuevo: escaneá el QR otra vez en los celulares que quieras.');
                void load();
              }}
            />
          </div>
        </div>
      )}
      {on && (
        <p className="text-xs text-dim">
          La primera vez, Windows te va a preguntar si dejás que Nahizu Sensei use la red: elegí
          «Redes privadas». Desde el celular podés ver la partida y cambiar ajustes simples, pero no
          tocar tus keys.
        </p>
      )}
    </section>
  );
}
