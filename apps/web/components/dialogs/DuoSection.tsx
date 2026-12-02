'use client';

import { useState } from 'react';
import { useDuo } from '@/lib/useDuo';
import { useToast } from '@/components/ui/Toast';

const LABEL = {
  idle: 'Sin conexión',
  waiting: 'Esperando la respuesta de tu dúo…',
  connecting: 'Conectando…',
  connected: 'Conectado',
  closed: 'Se cortó la conexión',
  failed: 'No se pudo conectar (¿están en redes distintas con firewall?)',
} as const;

/** Modo dúo: emparejamiento copiando y pegando un texto (sin server propio). Solo se comparte un resumen; se corta cuando quieras. */
export function DuoSection() {
  const duo = useDuo();
  const { toast } = useToast();
  const [mode, setMode] = useState<'none' | 'host' | 'guest'>('none');
  const [mine, setMine] = useState('');
  const [theirs, setTheirs] = useState('');
  const [busy, setBusy] = useState(false);
  const copy = async (t: string) => {
    try {
      await navigator.clipboard.writeText(t);
      toast('ok', 'Copiado: pegáselo a tu dúo.');
    } catch {
      toast('error', 'No pude copiar solo: seleccioná el texto y copialo a mano.');
    }
  };
  const reset = () => {
    setMode('none');
    setMine('');
    setTheirs('');
  };
  const live = duo.status === 'connected';

  return (
    <section
      className="flex flex-col gap-3 rounded-lg border border-line bg-raised p-3 text-sm"
      data-testid="duo-section"
    >
      <div>
        <span className="font-semibold">Modo dúo</span>
        <span className="block text-xs text-dim">
          Mirá el estado de tu compañero en tu pantalla (campeón, próximo ítem, ventana de poder).
          Se conectan directo, sin server, copiando un texto. Solo se comparte un resumen: nunca
          keys ni nombres.
        </span>
      </div>
      <div className="flex flex-wrap items-center gap-2" role="status" data-testid="duo-status">
        <span className={live ? 'text-ok' : 'text-dim'}>{LABEL[duo.status]}</span>
        {duo.code && duo.status !== 'idle' && (
          <span
            className="num rounded-md border border-line px-2 py-0.5 text-xs"
            data-tip="Tiene que verse igual en las dos pantallas"
          >
            Código de verificación: <strong>{duo.code}</strong>
          </span>
        )}
        {(live || duo.status === 'waiting' || duo.status === 'connecting') && (
          <button
            type="button"
            onClick={() => {
              duo.disconnect();
              reset();
            }}
            className="ml-auto rounded-lg border border-line px-3 py-1 text-xs hover:border-bad hover:text-bad"
            data-testid="duo-disconnect"
          >
            Cortar
          </button>
        )}
      </div>
      {!live && mode === 'none' && (
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              setMode('host');
              setMine(await duo.createOffer());
              setBusy(false);
            }}
            className="rounded-lg border border-line px-3 py-1.5 font-semibold hover:border-accent"
            data-testid="duo-invite"
          >
            Invitar a mi dúo
          </button>
          <button
            type="button"
            onClick={() => setMode('guest')}
            className="rounded-lg border border-line px-3 py-1.5 font-semibold hover:border-accent"
            data-testid="duo-join"
          >
            Me invitaron
          </button>
        </div>
      )}
      {!live && mode === 'host' && (
        <div className="flex flex-col gap-2">
          <p>1. Copiá este texto y mandáselo a tu dúo (Discord, WhatsApp…):</p>
          <textarea
            readOnly
            value={mine}
            rows={3}
            className="rounded-lg border border-line bg-bg p-2 font-mono text-xs"
            aria-label="Tu invitación"
            data-testid="duo-offer"
          />
          <button
            type="button"
            onClick={() => void copy(mine)}
            className="self-start rounded-lg border border-line px-3 py-1 text-xs hover:border-accent"
          >
            Copiar
          </button>
          <p>2. Cuando te devuelva su respuesta, pegala acá:</p>
          <textarea
            value={theirs}
            onChange={(e) => setTheirs(e.target.value)}
            rows={3}
            className="rounded-lg border border-line bg-bg p-2 font-mono text-xs"
            aria-label="Respuesta de tu dúo"
            data-testid="duo-answer-in"
          />
          <button
            type="button"
            disabled={!theirs.trim()}
            onClick={async () =>
              (await duo.acceptAnswer(theirs))
                ? setTheirs('')
                : toast(
                    'error',
                    'Ese texto no sirve: pedile que lo copie entero (empieza con NHZ1.).',
                  )
            }
            className="self-start rounded-lg bg-accent px-4 py-1.5 font-semibold text-bg"
            data-testid="duo-connect"
          >
            Conectar
          </button>
        </div>
      )}
      {!live && mode === 'guest' && (
        <div className="flex flex-col gap-2">
          <p>1. Pegá la invitación que te mandó tu dúo:</p>
          <textarea
            value={theirs}
            onChange={(e) => setTheirs(e.target.value)}
            rows={3}
            className="rounded-lg border border-line bg-bg p-2 font-mono text-xs"
            aria-label="Invitación de tu dúo"
            data-testid="duo-offer-in"
          />
          <button
            type="button"
            disabled={!theirs.trim() || busy}
            onClick={async () => {
              setBusy(true);
              const a = await duo.acceptOffer(theirs);
              setBusy(false);
              if (a) setMine(a);
              else
                toast(
                  'error',
                  'Ese texto no sirve: pedile que lo copie entero (empieza con NHZ1.).',
                );
            }}
            className="self-start rounded-lg bg-accent px-4 py-1.5 font-semibold text-bg"
            data-testid="duo-accept"
          >
            Aceptar
          </button>
          {mine && (
            <>
              <p>2. Copiá tu respuesta y mandásela a tu dúo:</p>
              <textarea
                readOnly
                value={mine}
                rows={3}
                className="rounded-lg border border-line bg-bg p-2 font-mono text-xs"
                aria-label="Tu respuesta"
                data-testid="duo-answer-out"
              />
              <button
                type="button"
                onClick={() => void copy(mine)}
                className="self-start rounded-lg border border-line px-3 py-1 text-xs hover:border-accent"
              >
                Copiar
              </button>
            </>
          )}
        </div>
      )}
      {live && (
        <p className="text-xs text-dim">
          {duo.together
            ? 'Están en la misma partida: ves su estado en la pantalla de partida.'
            : 'Su estado aparece cuando estén en la misma partida.'}
        </p>
      )}
    </section>
  );
}
