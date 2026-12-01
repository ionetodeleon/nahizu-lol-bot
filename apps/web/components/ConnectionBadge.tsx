import type { ConnectionState } from '@lolcoach/shared';

const STYLE: Record<ConnectionState | 'unknown', { dot: string; label: string }> = {
  connected: { dot: 'bg-ok', label: 'Conectado' },
  connecting: { dot: 'bg-accent animate-pulse', label: 'Conectando…' },
  disconnected: { dot: 'bg-bad', label: 'Desconectado' },
  disabled: { dot: 'bg-dim/50', label: 'Desactivado' },
  unknown: { dot: 'bg-dim/50', label: 'Sin datos' },
};

export function ConnectionBadge({
  name,
  state,
}: {
  name: string;
  state: ConnectionState | undefined;
}) {
  const s = STYLE[state ?? 'unknown'];
  return (
    <div className="flex items-center gap-3 rounded-xl border border-line bg-panel px-4 py-3">
      <span className={`size-3 rounded-full ${s.dot}`} aria-hidden />
      <div>
        <div className="text-sm font-semibold uppercase tracking-wide text-dim">{name}</div>
        <div className="text-lg font-medium">{s.label}</div>
      </div>
    </div>
  );
}
