'use client';

import { useExpiring } from '@/lib/noticeTiming';

import { useEffect, useRef, useState } from 'react';
import {
  HOTKEY_LABEL,
  HOTKEY_NAMES,
  findConflict,
  isBareTypingKey,
  lolClash,
  prettyAccel,
  sameAccel,
} from '@/lib/hotkeys';
import {
  captureKeyDown,
  captureKeyUp,
  captureMouseDown,
  mergePeak,
  type CaptureStep,
} from '@/lib/hotkeyCapture';
import { isLit, useHotkeyPulse } from '@/lib/useHotkeyPulse';
import { readRegistration, waitForHotkey, type HotkeyRegistration } from '@/lib/globalHotkeys';
import { isTauri } from '@/lib/tauri';
import { KeyboardProbe } from './KeyboardProbe';
import {
  DEFAULT_HOTKEYS,
  readHotkeys,
  readPttMode,
  readPttSound,
  savePttMode,
  type PttMode,
  saveHotkeys,
  savePttSound,
  type Hotkeys,
} from '@/lib/usePushToTalk';

const LABEL = HOTKEY_LABEL;

/**
 * Teclas de la voz (tecla para hablar, confirmar y descartar). Cualquier tecla, combinación (Ctrl+Espacio, Ctrl+<, Alt+X…) o botón lateral del mouse,
 * capturada apretándola. En la app de escritorio son GLOBALES (valen con el juego en primer plano) y nunca le mandan nada al juego.
 */
export function HotkeysSection() {
  const [keys, setKeys] = useState<Hotkeys>(DEFAULT_HOTKEYS);
  const [capturing, setCapturing] = useState<keyof Hotkeys | null>(null);
  const [preview, setPreview] = useState('Apretá la combinación…');
  const peak = useRef<{
    ctrlKey?: boolean;
    altKey?: boolean;
    shiftKey?: boolean;
    metaKey?: boolean;
  }>({});
  const { pulses, now } = useHotkeyPulse(keys);
  const { value: warn, set: setWarn, hover: warnHover } = useExpiring<string>();
  const [sound, setSound] = useState(true);
  const [pttMode, setPttMode] = useState<PttMode>('toggle');
  const [reg, setReg] = useState<HotkeyRegistration[]>([]);
  const [probe, setProbe] = useState<Partial<Record<keyof Hotkeys, 'wait' | 'ok' | 'no'>>>({});
  useEffect(() => {
    const read = () => setReg(readRegistration());
    read();
    window.addEventListener('nahizu:hotkey-registration', read);
    return () => window.removeEventListener('nahizu:hotkey-registration', read);
  }, []);
  const test = async (k: keyof Hotkeys) => {
    setProbe((p) => ({ ...p, [k]: 'wait' }));
    const got = await waitForHotkey(keys[k]);
    setProbe((p) => ({ ...p, [k]: got ? 'ok' : 'no' }));
  };
  useEffect(() => {
    setKeys(readHotkeys());
    setSound(readPttSound());
    setPttMode(readPttMode());
  }, []);
  useEffect(() => {
    if (!capturing) return;
    peak.current = {};
    setPreview('Apretá la combinación…');
    const commit = (accel: string) => {
      const other = findConflict(keys, capturing, accel);
      if (other) {
        setWarn(
          `«${prettyAccel(accel)}» ya la usa «${LABEL[other]}». Elegí otra combinación: no puede haber dos funciones con la misma.`,
        );
        return;
      }
      setWarn(
        isBareTypingKey(accel)
          ? `«${prettyAccel(accel)}» sola también se activa cuando escribís (por ejemplo en el chat del juego). Si te molesta, probá con Ctrl, Alt o una tecla F.`
          : null,
      );
      setKeys((k) => {
        const next = { ...k, [capturing]: accel };
        saveHotkeys(next);
        return next;
      });
      setCapturing(null);
    };
    const apply = (step: CaptureStep) => {
      if (step.kind === 'cancel') setCapturing(null);
      else if (step.kind === 'accel') commit(step.accel);
      else if (step.kind === 'preview') setPreview(step.text);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.repeat) return;
      peak.current = mergePeak(peak.current, e);
      apply(captureKeyDown(e));
    };
    const onKeyUp = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      apply(captureKeyUp(e, peak.current));
    };
    const onMouseDown = (e: MouseEvent) => {
      const step = captureMouseDown(e.button, e);
      if (step.kind === 'none') return; // los clics normales siguen andando (para poder cancelar tocando el botón)
      e.preventDefault();
      e.stopPropagation();
      apply(step);
    };
    // Los botones laterales hacen «atrás/adelante» en el navegador: mientras se captura, se anulan.
    const block = (e: MouseEvent) => {
      if (e.button === 1 || e.button === 3 || e.button === 4) {
        e.preventDefault();
        e.stopPropagation();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('keyup', onKeyUp, true);
    window.addEventListener('mousedown', onMouseDown, true);
    window.addEventListener('mouseup', block, true);
    window.addEventListener('auxclick', block, true);
    return () => {
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('keyup', onKeyUp, true);
      window.removeEventListener('mousedown', onMouseDown, true);
      window.removeEventListener('mouseup', block, true);
      window.removeEventListener('auxclick', block, true);
    };
  }, [capturing, keys]);
  return (
    <fieldset
      className="flex flex-col gap-2 rounded-lg border border-line bg-raised p-3 text-sm"
      data-testid="hotkeys-section"
    >
      <legend className="px-1 text-xs font-semibold uppercase tracking-[0.14em] text-dim">
        Teclas de voz
      </legend>
      {(Object.keys(LABEL) as Array<keyof Hotkeys>).map((k) => (
        <div key={k} className="flex items-center justify-between gap-3">
          <span>{LABEL[k]}</span>
          <button
            type="button"
            onClick={() => setCapturing(capturing === k ? null : k)}
            className={`min-w-20 rounded-lg border px-3 py-1 font-mono ${capturing === k ? 'border-accent text-accent' : 'border-line'}`}
            aria-label={`${LABEL[k]}: ${prettyAccel(keys[k])}. Tocá para cambiarla`}
            data-testid={`hotkey-${k}`}
          >
            {capturing === k ? preview : prettyAccel(keys[k])}
          </button>
          <span
            className={`min-w-36 text-xs ${isLit(pulses[k], now) ? 'font-semibold text-ok' : 'text-dim'}`}
            role="status"
            aria-live="polite"
            data-testid={`hotkey-led-${k}`}
            data-lit={isLit(pulses[k], now) ? 'true' : 'false'}
          >
            {isLit(pulses[k], now)
              ? pulses[k].down
                ? 'Tecla detectada ✓ (apretada)'
                : 'Tecla detectada ✓'
              : 'Esperando tu tecla…'}
          </span>
          {isTauri() && (
            <button
              type="button"
              onClick={() => void test(k)}
              className="rounded-lg border border-line px-2 py-1 text-xs"
              data-testid={`hotkey-test-${k}`}
              disabled={probe[k] === 'wait'}
            >
              {probe[k] === 'wait' ? 'Apretala ahora…' : 'Probar tecla'}
            </button>
          )}
        </div>
      ))}
      {isTauri() &&
        HOTKEY_NAMES.map((k) => {
          const r = reg.find((x) => sameAccel(x.accel, keys[k]));
          const clash = r?.clash ?? lolClash(keys[k]);
          const msgs: string[] = [];
          if (r && !r.ok)
            msgs.push(
              `«${prettyAccel(keys[k])}» no se pudo usar${r.error ? `: ${r.error}` : ''}. Probá con otra tecla.`,
            );
          if (r?.ok && r.inUse)
            msgs.push(`«${prettyAccel(keys[k])}»: Esta tecla la usa otro programa, elegí otra.`);
          if (clash)
            msgs.push(`«${prettyAccel(keys[k])}» choca con el LoL: ${clash}. Mejor usá otra.`);
          if (probe[k] === 'ok') msgs.push(`«${prettyAccel(keys[k])}»: llegó la tecla, anda ✓`);
          if (probe[k] === 'no')
            msgs.push(
              `«${prettyAccel(keys[k])}»: no llegó nada en 8 segundos. Abrí la carpeta de logs (hotkeys.log) o probá otra tecla.`,
            );
          return msgs.map((m) => (
            <p
              key={`${k}-${m}`}
              className={`text-xs ${m.endsWith('✓') ? 'text-ok' : m.includes('choca con el LoL') ? 'text-dim' : 'text-bad'}`}
              role="status"
              data-testid={`hotkey-status-${k}`}
            >
              {m}
            </p>
          ));
        })}
      {isTauri() && (
        <div className="flex items-center justify-between gap-3" data-testid="ptt-mode">
          <span>Cómo usar la tecla para hablar</span>
          <select
            value={pttMode}
            onChange={(e) => {
              const m = e.target.value as PttMode;
              setPttMode(m);
              savePttMode(m);
            }}
            className="rounded-lg border border-line bg-bg px-2 py-1"
            aria-label="Cómo usar la tecla para hablar"
            data-testid="ptt-mode-select"
          >
            <option value="toggle">Alternar: una vez empieza, otra vez termina</option>
            <option value="hold">Mantener apretada</option>
          </select>
        </div>
      )}
      <label className="flex items-center gap-2">
        <input
          type="checkbox"
          checked={sound}
          onChange={(e) => {
            setSound(e.target.checked);
            savePttSound(e.target.checked);
          }}
          data-testid="ptt-sound"
        />
        Sonido corto al empezar y al terminar de escuchar
      </label>
      <KeyboardProbe />
      {warn && (
        <p className="text-xs text-bad" role="alert" data-testid="hotkey-warn" {...warnHover}>
          {warn}
        </p>
      )}
      <p className="text-xs text-dim" data-testid="hotkeys-help">
        {isTauri()
          ? 'Podés usar cualquier tecla, combinación (Ctrl + Espacio, Ctrl + <, Alt + X…) o botón lateral del mouse. Valen con el juego en primer plano: la app solo las escucha, nunca le manda teclas ni clics al LoL; la tecla sigue llegando al juego, así que elegí una que el LoL no use. Si con el juego en foco no se prende «Tecla detectada», probá iniciar Nahizu como administrador (arriba). '
          : 'En el navegador estas teclas valen con la ventana enfocada; en la app de escritorio son globales. '}
        Apretá el atajo para probarlo: se prende «Tecla detectada ✓» sin entrar a partida. Esc
        cancela al cambiar una tecla. Solo se graba tu micrófono mientras escuchás (entre que
        empezás y terminás de hablar); nada del sistema ni de Discord.
      </p>
    </fieldset>
  );
}
