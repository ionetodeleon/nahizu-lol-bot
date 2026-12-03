'use client';

import { useExpiring } from '@/lib/noticeTiming';

import { useEffect, useRef, useState } from 'react';
import { CALLOUT_SPELLS, chatLine, clock, type LiveSnapshot } from '@lolcoach/shared';
import { useToast } from '@/components/ui/Toast';
import { useVoice } from '@/components/ui/VoiceProvider';
import { SERVER_URL } from '@/lib/config';
import { useCallouts } from '@/lib/useCallouts';
import type { DdragonMaps } from '@/lib/useDdragon';
import { prettyAccel } from '@/lib/hotkeys';
import { defaultHotkeySource, usePushToTalk } from '@/lib/usePushToTalk';

const spellName = (k: string) => CALLOUT_SPELLS.find((s) => s.key === k)?.name ?? k;

/**
 * Voz y texto durante la partida: (1) timers de hechizos enemigos que anotás vos (a mano o diciéndolo: «jhin gastó flash», «¿el jungla tiene tp?»),
 * y (2) el asistente: preguntas sobre la partida respondidas solo con los datos de la app. Tecla para hablar (F9 por defecto, global: anda con el juego en primer plano) o escribir.
 */
export function VoiceCommands({
  snapshot,
  maps,
  sttAvailable,
}: {
  snapshot: LiveSnapshot;
  maps: DdragonMaps;
  /** ¿El server tiene IA para pasar la voz a texto (Whisper)? */
  sttAvailable: boolean;
}) {
  const { toast } = useToast();
  const { say } = useVoice();
  const co = useCallouts(snapshot, maps);
  const [text, setText] = useState('');
  const {
    value: reply,
    set: setReply,
    hover: replyHover,
  } = useExpiring<{ text: string; source: string }>();
  const [busy, setBusy] = useState(false);
  const timeRef = useRef(0);
  timeRef.current = snapshot.gameTime;
  const ptt = usePushToTalk({
    gameTime: () => timeRef.current,
    serverStt: sttAvailable,
    onError: (m) => toast('error', m),
    onTranscript: (t, at) => void submit(t, at),
  });

  async function submit(raw: string, spokeAt: number = timeRef.current) {
    const q = raw.trim();
    if (!q) return;
    // 1) ¿Es sobre hechizos enemigos? (reglas; no hace falta IA)
    const fb = co.handle(q, spokeAt);
    if (fb) {
      setReply({ text: fb, source: 'timers' });
      setText('');
      return;
    }
    // 2) Pregunta para el asistente.
    setBusy(true);
    try {
      const r = await fetch(`${SERVER_URL}/api/assistant`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question: q }),
      });
      const j = (await r.json()) as { answer?: string; source?: string; error?: string };
      if (!r.ok) throw new Error(j.error);
      setReply({ text: j.answer ?? '', source: j.source ?? 'datos' });
      if (j.answer)
        say({ event: 'assistant', key: `ask:${Date.now()}`, text: j.answer, priority: 2 });
      setText('');
    } catch {
      toast('error', 'No pude consultar al asistente. Revisá que la app local siga abierta.');
    } finally {
      setBusy(false);
    }
  }

  // Teclas de confirmar / descartar el pendiente: globales en la app de escritorio (valen con el juego en primer plano), de la ventana en el navegador.
  const confirmRef = useRef(co);
  confirmRef.current = co;
  const { confirm: confirmKey, discard: discardKey } = ptt.hotkeys;
  useEffect(
    () =>
      defaultHotkeySource().subscribe(
        (accel) => {
          if (accel === confirmKey) confirmRef.current.confirm();
          else if (accel === discardKey) confirmRef.current.discard();
        },
        () => {},
        [confirmKey, discardKey],
        (accel, error) =>
          toast('error', `No pude reservar la tecla ${accel} con el juego abierto (${error}).`),
      ),
    [confirmKey, discardKey],
  );

  const timerOf = (enemy: number, spell: string) =>
    co.timers.find((t) => t.enemy === enemy && t.spell === spell);
  const enemies = co.enemies;
  return (
    <section
      className="flex flex-col gap-3 rounded-xl border border-line bg-panel p-3.5"
      aria-label="Voz y asistente"
      data-testid="voice-commands"
    >
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="text-sm font-semibold uppercase tracking-[0.14em] text-dim">
          Voz y asistente
        </h3>
        <span className="text-xs text-dim" data-testid="ptt-hint">
          Mantené{' '}
          <kbd className="rounded border border-line px-1.5">{prettyAccel(ptt.hotkeys.ptt)}</kbd> y
          hablá
        </span>
        <button
          type="button"
          onPointerDown={() => void ptt.start()}
          onPointerUp={() => ptt.stop()}
          onPointerLeave={() => ptt.stop()}
          className={`ml-auto rounded-full border px-3 py-1 text-sm font-semibold ${ptt.state === 'recording' ? 'border-bad bg-bad/15 text-bad' : 'border-line hover:border-accent'}`}
          aria-label="Mantener apretado para hablar"
          data-testid="ptt-button"
        >
          {ptt.state === 'recording'
            ? '● Escuchando…'
            : ptt.state === 'transcribing'
              ? 'Procesando…'
              : '🎤 Hablar'}
        </button>
      </div>

      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void submit(text);
        }}
      >
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Preguntá (¿qué me armo contra Malphite?) o anotá («jhin gastó flash»)"
          aria-label="Pregunta o anotación"
          className="min-w-0 flex-1 rounded-lg border border-line bg-bg px-3 py-2 text-sm"
          maxLength={300}
          data-testid="assistant-input"
        />
        <button
          type="submit"
          disabled={busy || !text.trim()}
          className="rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-bg"
          data-testid="assistant-send"
        >
          {busy ? <span className="spinner" aria-hidden="true" /> : 'Enviar'}
        </button>
      </form>
      {reply && (
        <p className="text-base" role="status" data-testid="assistant-reply" {...replyHover}>
          {reply.text}
          <span className="ml-2 text-xs text-dim">
            {reply.source === 'ia'
              ? '✨ IA'
              : reply.source === 'datos'
                ? 'con los datos de la app'
                : ''}
          </span>
        </p>
      )}

      {co.pending.map((p) => (
        <div
          key={p.id}
          className="flex flex-wrap items-center gap-2 rounded-lg border border-line bg-bg/40 px-3 py-1.5 text-sm text-dim"
          data-testid="callout-pending"
        >
          <span>
            pendiente · ¿{p.championName} gastó {spellName(p.spell)}?
          </span>
          <button
            type="button"
            onClick={() => co.confirm(p.id)}
            className="rounded-md border border-ok/50 px-2 py-0.5 text-ok"
            data-testid="callout-confirm"
          >
            Sí ({prettyAccel(ptt.hotkeys.confirm)})
          </button>
          <button
            type="button"
            onClick={() => co.discard(p.id)}
            className="rounded-md border border-line px-2 py-0.5"
            data-testid="callout-discard"
          >
            No ({prettyAccel(ptt.hotkeys.discard)})
          </button>
        </div>
      ))}

      <ul className="flex flex-col gap-1.5" data-testid="callouts">
        {enemies.map((e, i) => {
          const spells = [
            'flash',
            ...co.timers.filter((t) => t.enemy === i && t.spell !== 'flash').map((t) => t.spell),
          ];
          return (
            <li key={e.name} className="flex flex-wrap items-center gap-2 text-sm">
              <span className="w-24 truncate font-semibold" data-tip={e.championName}>
                {e.championName}
              </span>
              {spells.map((sp) => {
                const t = timerOf(i, sp);
                const left = t ? Math.ceil(t.endsAt - snapshot.gameTime) : null;
                const ready = t && left !== null && left <= 0;
                return (
                  <span
                    key={sp}
                    className="inline-flex items-center gap-1"
                    data-testid="callout-chip"
                  >
                    <button
                      type="button"
                      onClick={() =>
                        t ? co.remove(t.key) : co.start(i, sp as 'flash', snapshot.gameTime)
                      }
                      className={`num rounded-lg border px-2 py-1 ${t ? (ready ? 'border-ok/60 text-ok' : 'border-bad/60 text-bad') : 'border-line text-dim hover:border-accent'}`}
                      aria-label={
                        t
                          ? `${spellName(sp)} de ${e.championName}: ${ready ? 'ya volvió' : `vuelve en ${clock(left ?? 0)}`}. Tocá para borrar`
                          : `Anotar que ${e.championName} gastó ${spellName(sp)}`
                      }
                      data-tip={
                        t
                          ? 'Tocá para borrar o corregir'
                          : `Tocá para anotar que gastó ${spellName(sp)} ahora`
                      }
                    >
                      {spellName(sp)} {t ? (ready ? 'listo' : clock(left ?? 0)) : ''}
                    </button>
                    {t && (
                      <button
                        type="button"
                        onClick={() => {
                          void navigator.clipboard?.writeText(
                            chatLine(e.championName, sp as 'flash', t.usedAt),
                          );
                          toast(
                            'ok',
                            `Copiado: ${chatLine(e.championName, sp as 'flash', t.usedAt)}`,
                          );
                        }}
                        className="rounded-md px-1.5 py-0.5 text-xs text-dim hover:text-ink"
                        aria-label="Copiar para el chat"
                        data-tip="Copiar para pegar en el chat"
                      >
                        ⧉
                      </button>
                    )}
                  </span>
                );
              })}
            </li>
          );
        })}
      </ul>
      <p className="text-xs text-dim">
        Todo se anota a mano o con tu voz: la app no mira la pantalla ni el juego. Con las Botas
        jonias de la lucidez visibles se ajusta el enfriamiento; las runas no se ven y no se
        cuentan.
      </p>
    </section>
  );
}
