import { NextResponse, type NextRequest } from 'next/server';
import { COOKIE, verifySession } from './lib/session';

/** Todo el panel pide sesión; solo el login y el callback de GitHub son públicos. */
export async function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;
  if (pathname === '/login' || pathname.startsWith('/api/auth/')) return NextResponse.next();
  const s = await verifySession(req.cookies.get(COOKIE)?.value, process.env.ADMIN_SESSION_SECRET);
  if (s) return NextResponse.next();
  if (pathname.startsWith('/api/')) return new NextResponse('No autorizado', { status: 401 });
  return NextResponse.redirect(new URL('/login', req.url));
}

export const config = { matcher: ['/((?!_next/|favicon.ico|logo).*)'] };
