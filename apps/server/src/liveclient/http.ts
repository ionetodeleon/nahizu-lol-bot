import { Agent, fetch as undiciFetch } from 'undici';

/** La Live Client API solo escucha en loopback. */
const LIVE_HOST = '127.0.0.1';

export class LiveClientHttpError extends Error {
  constructor(readonly status: number) {
    super(`Live Client API respondió ${status}`);
  }
}

/** Cliente de la Live Client Data API (HTTPS con certificado de Riot: el Agent acotado a 127.0.0.1, nunca global). */
export class LiveClientHttp {
  private readonly agent = new Agent({ connect: { rejectUnauthorized: false } });
  readonly baseUrl: string;

  constructor(port = 2999) {
    this.baseUrl = `https://${LIVE_HOST}:${port}/liveclientdata`;
  }

  async allGameData(timeoutMs = 2000): Promise<unknown> {
    const res = await undiciFetch(`${this.baseUrl}/allgamedata`, {
      dispatcher: this.agent,
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) throw new LiveClientHttpError(res.status);
    return res.json();
  }

  async close(): Promise<void> {
    await this.agent.close();
  }
}
