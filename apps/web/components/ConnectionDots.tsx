import type { ConnectionDetails, ConnectionState, ConnectionStatus } from '@lolcoach/shared';

const STYLE: Record<ConnectionState | 'unknown', { dot: string; label: string }> = {
  connected: { dot: 'bg-ok', label: 'Conectado' },
  connecting: { dot: 'bg-accent animate-pulse', label: 'Conectando…' },
  disconnected: { dot: 'bg-bad', label: 'Desconectado' },
  disabled: { dot: 'bg-dim/40', label: 'Desactivado' },
  idle: { dot: 'bg-dim/40', label: 'En espera' },
  configured: { dot: 'bg-ok/60', label: 'Key lista' },
  unknown: { dot: 'bg-dim/40', label: 'Sin datos' },
};

const ITEMS: Array<[keyof ConnectionStatus, string]> = [
  ['lcu', 'Cliente de LoL'],
  ['liveApi', 'Partida (Live API)'],
  ['riotApi', 'API de Riot'],
  ['llm', 'IA'],
];

/** Conexiones como puntitos discretos en una esquina; el estado va en el tooltip. */
export function ConnectionDots({
  status,
  details,
}: {
  status: ConnectionStatus | null;
  details?: ConnectionDetails | undefined;
}) {
  return (
    <ul aria-label="Conexiones" className="flex items-center gap-2.5" data-testid="connections">
      {ITEMS.map(([key, name]) => {
        const s = STYLE[status?.[key] ?? 'unknown'];
        const d = details?.[key];
        // Tooltip: estado + motivo concreto + qué hacer (si el server lo sabe).
        const tip = [`${name}: ${s.label}`, d?.reason, d?.action].filter(Boolean).join('\n');
        return (
          <li key={key} title={tip} className="flex items-center" data-testid={`dot-${key}`}>
            <span
              className={`size-2.5 rounded-full ${s.dot}`}
              role="img"
              aria-label={tip.replace(/\n/g, '. ')}
            />
          </li>
        );
      })}
    </ul>
  );
}
