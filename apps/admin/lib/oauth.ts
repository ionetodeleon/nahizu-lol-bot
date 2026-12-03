/** Login con GitHub hecho a mano (sin librerías): `state` anti-CSRF + comprobación del usuario permitido. */
export const STATE_COOKIE = 'nz_oauth_state';

export function authorizeUrl(clientId: string, state: string, redirectUri: string): string {
  const q = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    state,
    scope: 'read:user',
    allow_signup: 'false',
  });
  return `https://github.com/login/oauth/authorize?${q}`;
}

/** Cambia el `code` por el login del usuario. Devuelve `null` si algo falla. */
export async function githubLogin(
  code: string,
  o: { clientId: string; clientSecret: string; redirectUri: string },
  doFetch: typeof fetch = fetch,
): Promise<string | null> {
  try {
    const t = await doFetch('https://github.com/login/oauth/access_token', {
      method: 'POST',
      headers: { accept: 'application/json', 'content-type': 'application/json' },
      body: JSON.stringify({
        client_id: o.clientId,
        client_secret: o.clientSecret,
        code,
        redirect_uri: o.redirectUri,
      }),
    });
    const { access_token } = (await t.json()) as { access_token?: string };
    if (!access_token) return null;
    const u = await doFetch('https://api.github.com/user', {
      headers: {
        authorization: `Bearer ${access_token}`,
        accept: 'application/vnd.github+json',
        'user-agent': 'nahizu-admin',
      },
    });
    const { login } = (await u.json()) as { login?: string };
    return typeof login === 'string' ? login : null;
  } catch {
    return null;
  }
}
