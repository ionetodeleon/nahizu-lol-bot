'use client';

import { useExpiring } from '@/lib/noticeTiming';

import { useEffect, useState } from 'react';
import { accelFromEvent, isGlobalSafe, lolClash, prettyAccel } from '@/lib/hotkeys';
import { readRegistration, waitForHotkey, type HotkeyRegistration } from '@/lib/globalHotkeys';
import { isTauri } from '@/lib/tauri';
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

const LABEL: Record<keyof Hotkeys, string> = {
  ptt: 'Tecla para hablar (mantener apretada)',
  confirm: 'Confirmar el hechizo pendiente',
  discard: 'Descartar el pendiente',
};

/** Teclas de la voz (tecla para hablar, confirmar y descartar). En la app de escritorio son GLOBALES (valen con el juego en primer plano) y nunca le mandan nada al juego. */
export function HotkeysSection() {
  const [keys, setKeys] = useState<Hotkeys>(DEFAULT_HOTKEYS);
  const [capturing, setCapturing] = useState<keyof Hotkeys | null>(null);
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
    const on = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.code === 'Escape') return setCapturing(null);
      const accel = accelFromEvent(e); // `null` = solo un modificador: se espera la tecla
      if (!accel) return;
      // Una letra o un número solos, como atajo global, se bloquearían en todo Windows (también al escribir en el chat del juego).
      if (isTauri() && !isGlobalSafe(accel)) {
        setWarn(
          `«${prettyAccel(accel)}» sola se bloquearía en todo Windows, también en el chat del juego. Usá una tecla F (F8, F9…) o sumá Ctrl, Alt o Shift.`,
        );
        return;
      }
      setWarn(null);
      setKeys((k) => {
        const next = { ...k, [capturing]: accel };
        saveHotkeys(next);
        return next;
      });
      setCapturing(null);
    };
    window.addEventListener('keydown', on, true);
    return () => window.removeEventListener('keydown', on, true);
  }, [capturing]);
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
            {capturing === k ? 'Apretá una tecla…' : prettyAccel(keys[k])}
          </button>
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
        (Object.keys(LABEL) as Array<keyof Hotkeys>).map((k) => {
          const r = reg.find((x) => x.accel === keys[k]);
          const clash = r?.clash ?? lolClash(keys[k]);
          const msgs: string[] = [];
          if (r && !r.ok)
            msgs.push(
              `«${prettyAccel(keys[k])}» no se pudo registrar${r.error ? `: ${r.error}` : ''}. Probá con otra tecla.`,
            );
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
              className={`text-xs ${m.endsWith('✓') ? 'text-ok' : 'text-bad'}`}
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
      {warn && (
        <p className="text-xs text-bad" role="alert" data-testid="hotkey-warn" {...warnHover}>
          {warn}
        </p>
      )}
      <p className="text-xs text-dim">
        {isTauri()
          ? 'Estas teclas valen con el juego en primer plano (en «Sin bordes»): la app solo las reserva para ella, nunca le manda teclas ni clics al LoL. Esa tecla no llega al juego mientras la app esté abierta. '
          : 'En el navegador estas teclas valen con la ventana enfocada; en la app de escritorio son globales. '}
        Esc cancela. Solo se graba tu micrófono mientras escuchás (entre que empezás y terminás de
        hablar); nada del sistema ni de Discord.
      </p>
    </fieldset>
  );
}
