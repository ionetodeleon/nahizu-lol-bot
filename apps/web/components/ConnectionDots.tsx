import type { ConnectionState, ConnectionStatus } from '@lolcoach/shared';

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
export function ConnectionDots({ status }: { status: ConnectionStatus | null }) {
  return (
    <ul aria-label="Conexiones" className="flex items-center gap-2.5" data-testid="connections">
      {ITEMS.map(([key, name]) => {
        const s = STYLE[status?.[key] ?? 'unknown'];
        return (
          <li key={key} title={`${name}: ${s.label}`} className="flex items-center">
            <span
              className={`size-2.5 rounded-full ${s.dot}`}
              role="img"
              aria-label={`${name}: ${s.label}`}
            />
          </li>
        );
      })}
    </ul>
  );
}
