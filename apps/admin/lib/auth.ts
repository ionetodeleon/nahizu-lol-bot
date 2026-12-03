import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { env } from './env';
import { COOKIE, verifySession } from './session';

/** Usuario con sesión válida, o `null`. */
export async function currentUser(): Promise<string | null> {
  const jar = await cookies();
  const s = await verifySession(jar.get(COOKIE)?.value, env.sessionSecret);
  return s?.user ?? null;
}

/** Para páginas y acciones: sin sesión válida (y usuario permitido) manda al login. */
export async function requireAdmin(): Promise<string> {
  const u = await currentUser();
  if (!u || u.toLowerCase() !== env.allowedUser.toLowerCase()) redirect('/login');
  return u;
}
