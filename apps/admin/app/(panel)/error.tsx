'use client';

import { Notice } from '@/components/ui';

export default function PanelError({ reset }: { error: Error; reset: () => void }) {
  return (
    <div className="flex flex-col gap-3">
      <Notice>
        No pude cargar esta sección. Probá de nuevo; si sigue, revisá los logs de Vercel.
      </Notice>
      <button
        onClick={reset}
        className="self-start rounded-lg border border-line px-4 py-1.5 text-sm hover:border-accent"
      >
        Reintentar
      </button>
    </div>
  );
}
