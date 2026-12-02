'use client';

import { useState } from 'react';

/** Copia un texto y muestra «Copiado» un momento. */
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
        /* sin portapapeles */
      }
      t.remove();
    }
    setDone(true);
    setTimeout(() => setDone(false), 1800);
  };
  return (
    <button
      type="button"
      onClick={() => void copy()}
      aria-live="polite"
      className="rounded-md border border-line px-2.5 py-1 text-xs font-medium text-dim transition hover:border-accent hover:text-ink"
    >
      {done ? 'Copiado' : label}
    </button>
  );
}
