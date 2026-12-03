import crypto from 'node:crypto';
import { NextResponse } from 'next/server';
import { env } from '@/lib/env';
import { authorizeUrl, STATE_COOKIE } from '@/lib/oauth';

export async function GET(req: Request) {
  if (!env.githubClientId || !env.sessionSecret)
    return new NextResponse('Faltan GITHUB_CLIENT_ID y ADMIN_SESSION_SECRET.', { status: 500 });
  const origin = new URL(req.url).origin;
  const state = crypto.randomBytes(16).toString('hex');
  const res = NextResponse.redirect(
    authorizeUrl(env.githubClientId, state, `${origin}/api/auth/callback`),
  );
  res.cookies.set(STATE_COOKIE, state, {
    httpOnly: true,
    secure: true,
    sameSite: 'lax',
    path: '/',
    maxAge: 600,
  });
  return res;
}
