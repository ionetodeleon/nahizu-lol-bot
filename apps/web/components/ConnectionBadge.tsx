import type { ConnectionState } from '@lolcoach/shared';

const STYLE: Record<ConnectionState | 'unknown', { dot: string; label: string }> = {
  connected: { dot: 'bg-ok', label: 'Conectado' },
  connecting: { dot: 'bg-accent animate-pulse', label: 'Conectando…' },
  disconnected: { dot: 'bg-bad', label: 'Desconectado' },
  disabled: { dot: 'bg-dim/50', label: 'Desactivado' },
  idle: { dot: 'bg-dim/50', label: 'En espera' },
  configured: { dot: 'bg-ok/60', label: 'Key lista' },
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
    <div
      className="flex items-center gap-2 rounded-lg border border-line bg-panel px-3 py-2"
      title={`${name}: ${s.label}`}
    >
      <span className={`size-2.5 rounded-full ${s.dot}`} aria-hidden />
      <div className="leading-tight">
        <div className="text-xs font-semibold uppercase tracking-wide text-dim">{name}</div>
        <div className="text-sm font-medium">{s.label}</div>
      </div>
    </div>
  );
}
