'use client';

import { useExpiring } from '@/lib/noticeTiming';

import { useEffect, useRef, useState } from 'react';
import { CALLOUT_SPELLS, chatLine, clock, type LiveSnapshot } from '@lolcoach/shared';
import { useToast } from '@/components/ui/Toast';
import { useVoice } from '@/components/ui/VoiceProvider';
import { SERVER_URL } from '@/lib/config';
import type { useCallouts } from '@/lib/useCallouts';
import { prettyAccel, sameAccel } from '@/lib/hotkeys';
import { defaultHotkeySource, usePushToTalk, type HotkeySource } from '@/lib/usePushToTalk';

const NO_HOTKEYS: HotkeySource = { subscribe: () => () => {} };
const spellName = (k: string) => CALLOUT_SPELLS.find((s) => s.key === k)?.name ?? k;

/**
 * Voz y texto durante la partida: (1) timers de hechizos enemigos que anotás vos (a mano o diciéndolo: «jhin gastó flash», «¿el jungla tiene tp?»),
 * y (2) el asistente: preguntas sobre la partida respondidas solo con los datos de la app. Tecla para hablar (F9 por defecto, global: anda con el juego en primer plano) o escribir.
 */
export function VoiceCommands({
  snapshot,
  sttAvailable,
  co,
  engine = false,
}: {
  snapshot: LiveSnapshot;
  /** Los timers de hechizos (compartidos con el panel de enemigos). */
  co: ReturnType<typeof useCallouts>;
  /** ¿El server tiene IA para pasar la voz a texto (Whisper)? */
  sttAvailable: boolean;
  /** `true` = el motor de voz: siempre montado durante la partida, registra las teclas globales y muestra su aviso flotante. Si no, es el panel de la pestaña Voz (sin teclas globales: no se registran dos veces). */
  engine?: boolean;
}) {
  const { toast } = useToast();
  const { say } = useVoice();
  const [text, setText] = useState('');
  const {
    value: reply,
    set: setReply,
    hover: replyHover,
  } = useExpiring<{ text: string; source: string; undo?: (() => void) | undefined }>();
  // «¿Jinx o Jhin?»: necesita una decisión, así que NO se cierra sola.
  const [ask, setAsk] = useState<{
    text: string;
    options: Array<{ label: string; pick: () => string }>;
  } | null>(null);
  const [busy, setBusy] = useState(false);
  const timeRef = useRef(0);
  timeRef.current = snapshot.gameTime;
  const ptt = usePushToTalk({
    gameTime: () => timeRef.current,
    serverStt: sttAvailable,
    source: engine ? defaultHotkeySource() : NO_HOTKEYS,
    onError: (m) => toast('error', m),
    onTranscript: (t, at) => void submit(t, at),
  });

  async function submit(raw: string, spokeAt: number = timeRef.current) {
    const q = raw.trim();
    if (!q) return;
    setBusy(true);
    setAsk(null);
    try {
      // El server entiende primero con reglas (instantáneo) y solo usa la IA si hace falta; devuelve una intención estructurada.
      const r = await fetch(`${SERVER_URL}/api/assistant`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          question: q,
          timers: co.timers.map((t) => ({
            champion: t.championName,
            spell: t.spell,
            endsAt: t.endsAt,
          })),
        }),
      });
      const j = (await r.json()) as {
        intent?: string;
        champion?: string | null;
        spell?: string | null;
        minute?: number | null;
        answer?: string;
        ambiguous?: string[] | null;
        confirm?: boolean;
        source?: string;
        error?: string;
      };
      if (!r.ok) throw new Error(j.error);
      const out = co.apply(
        {
          intent: j.intent ?? 'unknown',
          champion: j.champion ?? null,
          spell: j.spell ?? null,
          minute: j.minute ?? null,
          answer: j.answer ?? '',
          ambiguous: j.ambiguous ?? null,
          confirm: j.confirm === true,
        },
        spokeAt,
      );
      if (out.options) setAsk({ text: out.text, options: out.options });
      else {
        setReply({
          text: out.text || 'No entendí. Probá con «jinx gastó flash» o «qué me armo».',
          source: j.source === 'ia' ? 'ia' : j.source === 'reglas' ? 'reglas' : 'datos',
          undo: out.undo,
        });
        // Solo se dice en voz alta lo que es una respuesta (no la confirmación de un timer).
        if (out.text && !out.undo && j.intent !== 'spell_used' && j.intent !== 'spell_query')
          say({ event: 'assistant', key: `ask:${Date.now()}`, text: out.text, priority: 2 });
      }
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
      (engine ? defaultHotkeySource() : NO_HOTKEYS).subscribe(
        (accel) => {
          if (sameAccel(accel, confirmKey)) confirmRef.current.confirm();
          else if (sameAccel(accel, discardKey)) confirmRef.current.discard();
        },
        () => {},
        [confirmKey, discardKey],
        (accel, error) =>
          toast('error', `No pude escuchar la tecla ${accel} con el juego abierto (${error}).`),
        ['confirm', 'discard'],
      ),
    [confirmKey, discardKey],
  );

  const feedback = (
    <>
      {ask && (
        <div
          className="flex flex-wrap items-center gap-2"
          role="status"
          data-testid="assistant-ask"
        >
          <span className="text-base">{ask.text}</span>
          {ask.options.map((o) => (
            <button
              key={o.label}
              type="button"
              onClick={() => {
                const text = o.pick();
                setAsk(null);
                setReply({ text, source: 'reglas' });
              }}
              className="rounded-lg border border-accent/60 px-3 py-1 text-sm font-semibold hover:bg-accent/10"
              data-testid="assistant-option"
            >
              {o.label}
            </button>
          ))}
          <button
            type="button"
            onClick={() => setAsk(null)}
            className="rounded-lg border border-line px-3 py-1 text-sm text-dim hover:text-ink"
          >
            Ninguno
          </button>
        </div>
      )}
      {reply && (
        <p
          className="flex flex-wrap items-center gap-2 text-base"
          role="status"
          data-testid="assistant-reply"
          {...replyHover}
        >
          <span>{reply.text}</span>
          {reply.undo && (
            <button
              type="button"
              onClick={() => {
                reply.undo?.();
                setReply({ text: 'Deshecho.', source: 'reglas' });
              }}
              className="rounded-md border border-line px-2 py-0.5 text-sm hover:border-bad hover:text-bad"
              data-testid="assistant-undo"
            >
              Deshacer
            </button>
          )}
          <span className="text-xs text-dim">
            {reply.source === 'ia'
              ? '✨ IA'
              : reply.source === 'datos'
                ? 'con los datos de la app'
                : ''}
          </span>
        </p>
      )}
    </>
  );
  // Los «¿X gastó Y?» pendientes los muestra siempre el motor de voz (un solo lugar, aunque la pestaña Voz esté cerrada).
  const pendingEl = (
    <>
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
    </>
  );
  const timerOf = (enemy: number, spell: string) =>
    co.timers.find((t) => t.enemy === enemy && t.spell === spell);
  const enemies = co.enemies;
  if (engine) {
    const busyNow = ptt.state !== 'idle';
    const anything = busyNow || reply || ask || co.pending.length > 0;
    if (!anything) return null;
    return (
      <div
        className="pointer-events-auto fixed bottom-4 right-4 z-[60] flex max-w-md flex-col gap-2 rounded-xl border border-line bg-raised p-3 text-sm shadow-2xl"
        data-testid="voice-engine"
        role="status"
      >
        {busyNow && (
          <span
            className={`font-semibold ${ptt.state === 'recording' ? 'text-bad' : 'text-dim'}`}
            data-testid="voice-engine-state"
          >
            {ptt.state === 'recording'
              ? `● Escuchando… (${prettyAccel(ptt.hotkeys.ptt)} ${ptt.mode === 'toggle' ? 'otra vez para terminar' : 'soltala para terminar'})`
              : 'Procesando…'}
          </span>
        )}
        {feedback}
        {pendingEl}
      </div>
    );
  }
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
      {feedback}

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
