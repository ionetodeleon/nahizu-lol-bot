import type { FastifyInstance, FastifyReply } from 'fastify';
import { z } from 'zod';
import type { SimAction } from './engine';
import { fakeCompletion } from './fake-llm';
import type { SimService } from './service';

const Phase = z.enum(['Lobby', 'ChampSelect', 'InProgress', 'EndOfGame']);
const Action: z.ZodType<SimAction> = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('enemyBuys'), index: z.number().int(), itemId: z.number().int() }),
  z.object({ kind: z.literal('enemySells'), index: z.number().int(), itemId: z.number().int() }),
  z.object({ kind: z.literal('enemyKills'), index: z.number().int() }),
  z.object({ kind: z.literal('enemyDies'), index: z.number().int() }),
  z.object({ kind: z.literal('enemyLevel'), index: z.number().int() }),
  z.object({ kind: z.literal('meBuys'), itemId: z.number().int() }),
  z.object({ kind: z.literal('meSells'), itemId: z.number().int() }),
  z.object({ kind: z.literal('meKills') }),
  z.object({ kind: z.literal('meDies') }),
  z.object({ kind: z.literal('meLevel') }),
  z.object({ kind: z.literal('gold'), delta: z.number() }),
]);

const Control = z.discriminatedUnion('action', [
  z.object({ action: z.literal('play') }),
  z.object({ action: z.literal('pause') }),
  z.object({ action: z.literal('speed'), speed: z.number() }),
  z.object({ action: z.literal('seek'), t: z.number() }),
  z.object({ action: z.literal('advance'), t: z.number() }),
  z.object({ action: z.literal('step'), delta: z.number().int() }),
  z.object({ action: z.literal('csStep'), step: z.number().int() }),
  z.object({ action: z.literal('phase'), phase: Phase }),
  z.object({ action: z.literal('load'), name: z.string() }),
  z.object({ action: z.literal('loadJson'), json: z.string().max(500_000) }),
  z.object({ action: z.literal('act'), event: Action }),
  z.object({ action: z.literal('lcuReset') }),
  z.object({
    action: z.literal('windowMode'),
    mode: z.enum(['fullscreen', 'windowed', 'borderless']).nullable(),
  }),
]);

/** `/api/dev/*`: solo existen con `SIM=1`. */
export function registerSimRoutes(
  app: FastifyInstance,
  getSim: () => SimService | undefined,
): void {
  // El simulador se crea después del server (necesita el pipeline): las rutas lo buscan en cada pedido.
  const need = (reply: FastifyReply): SimService | null => {
    const sim = getSim();
    if (!sim) void reply.code(503).send({ error: 'El simulador todavía está arrancando.' });
    return sim ?? null;
  };
  const fail = (reply: FastifyReply, err: unknown) =>
    reply.code(400).send({
      error:
        err instanceof z.ZodError
          ? err.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')
          : String(err instanceof Error ? err.message : err),
    });

  app.get('/api/dev/state', async (_req, reply) => {
    const sim = need(reply);
    return sim ? sim.status() : reply;
  });

  // IA falsa (OpenAI-compatible): la app la usa como `LLM_BASE_URL` cuando corre en modo simulador.
  app.post('/api/dev/llm/v1/chat/completions', async (req) => fakeCompletion(req.body));
  // El SDK manda el audio como multipart: la IA falsa lo acepta tal cual (no lo mira).
  app.addContentTypeParser('multipart/form-data', { parseAs: 'buffer' }, (_req, body, done) =>
    done(null, body),
  );
  // Voz a texto falsa: devuelve lo que se haya dejado con `POST /api/dev/stt-text { text }` (o una frase de ejemplo), para probar la tecla para hablar sin micrófono.
  let nextTranscript = 'jhin gastó flash';
  app.post('/api/dev/stt-text', async (req) => {
    nextTranscript = String((req.body as { text?: string })?.text ?? '');
    return { ok: true };
  });
  app.post('/api/dev/llm/v1/audio/transcriptions', async () => ({ text: nextTranscript }));

  app.post('/api/dev/control', async (req, reply) => {
    const sim = need(reply);
    if (!sim) return reply;
    const parsed = Control.safeParse(req.body);
    if (!parsed.success) return fail(reply, parsed.error);
    const c = parsed.data;
    try {
      switch (c.action) {
        case 'play':
          sim.play();
          break;
        case 'pause':
          sim.pause();
          break;
        case 'speed':
          sim.setSpeed(c.speed);
          break;
        case 'seek':
          sim.seek(c.t);
          break;
        case 'advance':
          sim.advanceTo(c.t);
          break;
        case 'step':
          sim.stepFrame(c.delta);
          break;
        case 'csStep':
          sim.setChampSelectStep(c.step);
          break;
        case 'phase':
          sim.setPhase(c.phase);
          break;
        case 'load':
          sim.load(c.name);
          break;
        case 'loadJson':
          sim.loadJson(c.json);
          break;
        case 'act':
          sim.act(c.event);
          break;
        case 'lcuReset':
          sim.resetLcu();
          break;
        case 'windowMode':
          sim.setWindowMode(c.mode);
          break;
      }
    } catch (err) {
      return fail(reply, err);
    }
    return sim.status();
  });
}
