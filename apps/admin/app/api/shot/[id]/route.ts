import { getScreenshot } from '../../../../../proxy/src/feedback.js';
import { currentUser } from '@/lib/auth';
import { getKV } from '@/lib/kv';

/** Captura de un ticket (solo con sesión): se sirve como imagen desde el servidor del panel. */
export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  if (!(await currentUser())) return new Response('No autorizado', { status: 401 });
  const { id } = await ctx.params;
  const data = await getScreenshot(getKV(), id.replace(/[^\w-]/g, ''));
  const m = data?.match(/^data:(image\/(?:jpeg|png|webp));base64,(.+)$/);
  if (!m) return new Response('No hay captura', { status: 404 });
  return new Response(Buffer.from(m[2]!, 'base64'), {
    headers: { 'content-type': m[1]!, 'cache-control': 'private, no-store' },
  });
}
