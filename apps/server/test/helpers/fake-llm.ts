import http from 'node:http';
import type { AddressInfo } from 'node:net';

export interface FakeLlmRequest {
  auth: string | undefined;
  body: {
    model: string;
    messages: Array<{ role: string; content: string }>;
    response_format?: {
      type: string;
      json_schema?: {
        name: string;
        strict?: boolean;
        schema: { properties: { nextItemId: { enum: number[] } } };
      };
    };
  };
}
export type FakeLlmReply = {
  status?: number;
  headers?: Record<string, string>;
  content?: string;
  error?: string;
  usage?: { prompt_tokens: number; completion_tokens: number };
};

export interface FakeLlm {
  baseUrl: string;
  requests: FakeLlmRequest[];
  /** Respuestas en orden (la última se repite). Función: decide según el pedido. */
  replies: Array<FakeLlmReply | ((req: FakeLlmRequest, n: number) => FakeLlmReply)>;
  close(): Promise<void>;
}

/** Servidor OpenAI-compatible falso (POST /v1/chat/completions). */
export async function startFakeLlm(): Promise<FakeLlm> {
  const requests: FakeLlmRequest[] = [];
  const replies: FakeLlm['replies'] = [];
  const server = http.createServer((req, res) => {
    let raw = '';
    req.on('data', (c) => (raw += c));
    req.on('end', () => {
      const parsed: FakeLlmRequest = {
        auth: req.headers.authorization,
        body: JSON.parse(raw || '{}'),
      };
      requests.push(parsed);
      const n = requests.length;
      const pick = replies[Math.min(n - 1, replies.length - 1)];
      const reply = typeof pick === 'function' ? pick(parsed, n) : (pick ?? {});
      if (reply.status && reply.status >= 400) {
        res.writeHead(reply.status, {
          'Content-Type': 'application/json',
          ...(reply.headers ?? {}),
        });
        return void res.end(
          JSON.stringify({
            error: { message: reply.error ?? 'error', type: 'invalid_request_error' },
          }),
        );
      }
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          id: 'x',
          object: 'chat.completion',
          created: 0,
          model: parsed.body.model,
          choices: [
            {
              index: 0,
              finish_reason: 'stop',
              message: { role: 'assistant', content: reply.content ?? '' },
            },
          ],
          usage: reply.usage ?? { prompt_tokens: 100, completion_tokens: 20, total_tokens: 120 },
        }),
      );
    });
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  return {
    baseUrl: `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1`,
    requests,
    replies,
    close: () =>
      new Promise<void>((r) => {
        server.closeAllConnections();
        server.close(() => r());
      }),
  };
}
