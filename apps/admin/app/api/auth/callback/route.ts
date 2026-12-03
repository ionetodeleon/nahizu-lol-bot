import { NextResponse } from 'next/server';
import { env } from '@/lib/env';
import { githubLogin, STATE_COOKIE } from '@/lib/oauth';
import { COOKIE, isAllowedUser, MAX_AGE_SEC, signSession } from '@/lib/session';

export async function GET(req: Request) {
  const url = new URL(req.url);
  const state = url.searchParams.get('state');
  const code = url.searchParams.get('code');
  const saved = req.headers.get('cookie')?.match(new RegExp(`${STATE_COOKIE}=([^;]+)`))?.[1];
  const bad = (why: string) => NextResponse.redirect(new URL(`/login?error=${why}`, url.origin));
  if (!code || !state || state !== saved) return bad('estado');
  const login = await githubLogin(code, {
    clientId: env.githubClientId,
    clientSecret: env.githubClientSecret,
    redirectUri: `${url.origin}/api/auth/callback`,
  });
  if (!login) return bad('github');
  if (!isAllowedUser(login, env.allowedUser)) return bad('usuario');
  const res = NextResponse.redirect(new URL('/', url.origin));
  res.cookies.set(COOKIE, await signSession(login, env.sessionSecret), {
    httpOnly: true,
    secure: true,
    sameSite: 'lax',
    path: '/',
    maxAge: MAX_AGE_SEC,
  });
  res.cookies.delete(STATE_COOKIE);
  return res;
}
