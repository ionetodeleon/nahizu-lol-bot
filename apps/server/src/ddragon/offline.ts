import fs from 'node:fs';
import path from 'node:path';

/**
 * `fetch` falso que sirve Data Dragon desde una carpeta local (`fixtures/ddragon`): `/api/versions.json` y
 * `/cdn/<versión>/data/<locale>/<archivo>.json`. Lo usa el simulador (`pnpm dev:mock`) para andar sin internet y con datos fijos.
 */
export function offlineFetch(dir: string): typeof fetch {
  return (async (input: string | URL | Request) => {
    const url = new URL(
      typeof input === 'string' ? input : input instanceof URL ? input.href : input.url,
    );
    const rel = url.pathname.startsWith('/cdn/')
      ? url.pathname.replace(/^\/cdn\//, '')
      : url.pathname.replace(/^\/api\//, '');
    const file = path.join(dir, rel.replace('/data/', '/'));
    try {
      if (!path.resolve(file).startsWith(path.resolve(dir))) throw new Error('fuera de la carpeta');
      return new Response(fs.readFileSync(file), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    } catch {
      return new Response('{}', { status: 404 });
    }
  }) as typeof fetch;
}
