import type { ServerEvent } from '@lolcoach/shared';
import type { WebSocket } from 'ws';

/** Difusión a todos los clientes WS; guarda el último evento por clave para el estado inicial. */
export class Hub {
  private readonly clients = new Set<WebSocket>();
  private readonly last = new Map<string, ServerEvent>();

  add(socket: WebSocket): void {
    this.clients.add(socket);
    socket.on('close', () => this.clients.delete(socket));
    for (const event of this.last.values()) socket.send(JSON.stringify(event));
  }

  /** `sticky`: se reenvía a los clientes que se conecten después (reemplaza por `type`). */
  broadcast(event: ServerEvent, sticky = false): void {
    if (sticky) this.last.set(event.type, event);
    const payload = JSON.stringify(event);
    for (const c of this.clients) if (c.readyState === c.OPEN) c.send(payload);
  }

  get size(): number {
    return this.clients.size;
  }
}
