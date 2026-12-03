'use client';

import { useState } from 'react';
import { getNoticeMs } from '@/lib/noticeTiming';

/** Copia un texto al portapapeles y muestra «Copiado» un momento. */
export function CopyButton({ text, label = 'Copiar' }: { text: string; label?: string }) {
  const [done, setDone] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const t = document.createElement('textarea');
      t.value = text;
      document.body.appendChild(t);
      t.select();
      try {
        document.execCommand('copy');
      } catch {
        /* sin portapapeles: nada que hacer */
      }
      t.remove();
    }
    setDone(true);
    setTimeout(() => setDone(false), getNoticeMs());
  };
  return (
    <button
      type="button"
      onClick={() => void copy()}
      className="rounded-md border border-line px-2 py-0.5 text-xs text-dim hover:border-accent hover:text-ink"
      data-testid="copy-button"
    >
      {done ? 'Copiado' : label}
    </button>
  );
}
