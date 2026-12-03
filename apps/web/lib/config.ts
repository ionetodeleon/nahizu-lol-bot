const FIXED = process.env.NEXT_PUBLIC_SERVER_URL ?? 'http://localhost:4000';

/**
 * Dónde está el server. En la PC (app de escritorio o `localhost`) es el fijo; abierta desde el celular por la red local (la web la sirve el
 * mismo server), es el mismo origen de la página: ahí `localhost` sería el propio celular.
 */
function serverUrl(): string {
  if (typeof window === 'undefined') return FIXED;
  const { hostname, protocol, origin } = window.location;
  const local = /^(localhost|127\.0\.0\.1|\[::1\]|tauri\.localhost)$/.test(hostname);
  if (!local && protocol.startsWith('http')) return origin;
  // La app de escritorio elige el puerto del server (el suyo, o uno libre si estaba ocupado) y se lo cuenta a la ventana al crearla.
  const port = (window as unknown as { __NAHIZU_PORT__?: number }).__NAHIZU_PORT__;
  return typeof port === 'number' && port > 0 ? `http://127.0.0.1:${port}` : FIXED;
}

export const SERVER_URL = serverUrl();
export const WS_URL = SERVER_URL.replace(/^http/, 'ws') + '/ws';
