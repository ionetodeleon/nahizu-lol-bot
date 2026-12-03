'use client';

import { useExpiring } from '@/lib/noticeTiming';

import { useRef, useState } from 'react';
import { SERVER_URL } from '@/lib/config';
import { Dialog } from './Dialog';

const MAX_SIDE = 1280;

/** Reduce la captura a ≤1280 px y la pasa a JPEG: pesa poco y sale del navegador ya comprimida. */
async function downscale(file: File): Promise<string | null> {
  try {
    const bmp = await createImageBitmap(file);
    const k = Math.min(1, MAX_SIDE / Math.max(bmp.width, bmp.height));
    const c = document.createElement('canvas');
    c.width = Math.round(bmp.width * k);
    c.height = Math.round(bmp.height * k);
    c.getContext('2d')?.drawImage(bmp, 0, 0, c.width, c.height);
    for (const q of [0.7, 0.5, 0.35]) {
      const url = c.toDataURL('image/jpeg', q);
      if (url.length <= 380_000) return url;
    }
  } catch {
    /* imagen ilegible */
  }
  return null;
}

/** «Reportar un problema»: texto, captura opcional y (si querés) el log reciente. Va al panel del dueño, nunca a un tercero. */
export function ReportDialog({ onClose }: { onClose: () => void }) {
  const [text, setText] = useState('');
  const [category, setCategory] = useState<'bug' | 'idea' | 'otro'>('bug');
  const [shot, setShot] = useState<string | null>(null);
  const [includeLog, setIncludeLog] = useState(true);
  const [busy, setBusy] = useState(false);
  const { value: msg, set: setMsg, hover: msgHover } = useExpiring<{ ok: boolean; text: string }>();
  const fileRef = useRef<HTMLInputElement>(null);

  const send = async () => {
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch(`${SERVER_URL}/api/feedback`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ text, category, includeLog, ...(shot ? { screenshot: shot } : {}) }),
      });
      const b = (await res.json().catch(() => ({}))) as { ok?: boolean; message?: string };
      if (res.ok && b.ok) {
        setMsg({ ok: true, text: '¡Gracias! Recibí tu reporte.' });
        setText('');
        setShot(null);
      } else setMsg({ ok: false, text: b.message ?? 'No pude mandar el reporte.' });
    } catch {
      setMsg({ ok: false, text: 'No pude conectar con la app. Probá de nuevo.' });
    }
    setBusy(false);
  };

  return (
    <Dialog title="Reportar un problema" onClose={onClose} testId="report-dialog">
      <div className="flex flex-col gap-3 text-sm">
        <div className="flex gap-2" role="radiogroup" aria-label="Tipo de reporte">
          {(['bug', 'idea', 'otro'] as const).map((c) => (
            <button
              key={c}
              type="button"
              role="radio"
              aria-checked={category === c}
              onClick={() => setCategory(c)}
              className={`rounded-lg border px-3 py-1.5 ${category === c ? 'border-accent text-accent' : 'border-line'}`}
            >
              {c === 'bug' ? 'Error' : c === 'idea' ? 'Idea' : 'Otro'}
            </button>
          ))}
        </div>
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          maxLength={2000}
          rows={5}
          placeholder="Contanos qué pasó o qué te gustaría…"
          className="rounded-lg border border-line bg-raised p-3"
          data-testid="report-text"
        />
        <div className="flex flex-wrap items-center gap-3">
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            className="hidden"
            data-testid="report-file"
            onChange={async (e) => {
              const f = e.target.files?.[0];
              setShot(f ? await downscale(f) : null);
            }}
          />
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="rounded-lg border border-line px-3 py-1.5 hover:border-accent"
          >
            {shot ? 'Cambiar captura' : 'Adjuntar captura (opcional)'}
          </button>
          {shot && <span className="text-ok">Captura lista</span>}
        </div>
        <label className="flex items-start gap-2 text-xs text-dim">
          <input
            type="checkbox"
            checked={includeLog}
            onChange={(e) => setIncludeLog(e.target.checked)}
            className="mt-0.5"
          />
          <span>
            Incluir el estado de la app y el registro reciente, sin tu Riot ID ni datos personales
            (ayuda a encontrar el error).
          </span>
        </label>
        {msg && (
          <p
            className={msg.ok ? 'text-ok' : 'text-danger'}
            role="status"
            data-testid="report-msg"
            {...msgHover}
          >
            {msg.text}
          </p>
        )}
        <button
          type="button"
          disabled={busy || text.trim().length < 3}
          onClick={() => void send()}
          className="self-start rounded-lg bg-accent px-4 py-2 font-semibold text-bg disabled:opacity-50"
          data-testid="report-send"
        >
          {busy ? 'Enviando…' : 'Enviar'}
        </button>
      </div>
    </Dialog>
  );
}
