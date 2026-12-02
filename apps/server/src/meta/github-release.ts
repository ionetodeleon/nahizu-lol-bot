/**
 * Publica archivos como assets de un release de GitHub (el release `meta` del repo público de releases).
 * El release se marca como **prerelease** y sin "latest": así `releases/latest/download/latest.json` (el updater de la app) sigue apuntando al release de la app.
 * La key viaja solo en el header `Authorization`; nunca se imprime.
 */
export interface ReleaseFile {
  name: string;
  data: Uint8Array;
  contentType: string;
}

export interface GithubReleaseOptions {
  owner: string;
  repo: string;
  tag: string;
  token: string;
  fetch?: typeof fetch;
  apiBase?: string;
  uploadBase?: string;
  log?: (msg: string) => void;
  /** Título y texto del release si hay que crearlo. */
  title?: string;
  body?: string;
}

interface Release {
  id: number;
  assets: Array<{ id: number; name: string }>;
}

export class GithubReleaseError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

export async function publishAssets(
  o: GithubReleaseOptions,
  files: readonly ReleaseFile[],
): Promise<{ releaseId: number; urls: string[] }> {
  const f = o.fetch ?? fetch;
  const api = o.apiBase ?? 'https://api.github.com';
  const upload = o.uploadBase ?? 'https://uploads.github.com';
  const headers = {
    Authorization: `Bearer ${o.token}`,
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
    'User-Agent': 'nahizu-sensei-meta-publish',
  };
  const call = async (
    method: string,
    url: string,
    body?: string | Uint8Array,
    extra: Record<string, string> = {},
  ): Promise<Response> =>
    f(url, { method, headers: { ...headers, ...extra }, ...(body !== undefined ? { body } : {}) });
  const fail = async (what: string, res: Response): Promise<never> => {
    const text = await res.text().catch(() => '');
    const hint =
      res.status === 401 || res.status === 403
        ? ' (¿el token tiene permiso de escritura de contenido sobre el repo de releases?)'
        : res.status === 404
          ? ' (¿existe el repo y el token tiene acceso?)'
          : '';
    throw new GithubReleaseError(
      res.status,
      `${what}: GitHub respondió ${res.status}${hint} ${text.slice(0, 200)}`,
    );
  };

  // 1) El release `meta` (se crea la primera vez).
  let res = await call(
    'GET',
    `${api}/repos/${o.owner}/${o.repo}/releases/tags/${encodeURIComponent(o.tag)}`,
  );
  let release: Release | undefined;
  if (res.status === 404) {
    o.log?.(`Creo el release "${o.tag}" (prerelease, para no pisar el "latest" de la app)…`);
    res = await call(
      'POST',
      `${api}/repos/${o.owner}/${o.repo}/releases`,
      JSON.stringify({
        tag_name: o.tag,
        name: o.title ?? 'Meta (estadísticas del parche)',
        body:
          o.body ??
          'Estadísticas agregadas de partidas de alto elo que descarga la app de escritorio. Sin datos personales. No es una versión de la app.',
        prerelease: true,
        make_latest: 'false',
      }),
      { 'Content-Type': 'application/json' },
    );
    if (!res.ok) return fail('No pude crear el release', res);
    release = (await res.json()) as Release;
  } else if (!res.ok) return fail('No pude leer el release', res);
  else release = (await res.json()) as Release;

  // 2) Cada archivo reemplaza al asset del mismo nombre.
  if (!release) throw new GithubReleaseError(0, 'No pude obtener el release');
  const urls: string[] = [];
  for (const file of files) {
    const old = release.assets?.find((a) => a.name === file.name);
    if (old) {
      const d = await call('DELETE', `${api}/repos/${o.owner}/${o.repo}/releases/assets/${old.id}`);
      if (!d.ok && d.status !== 404) await fail(`No pude reemplazar ${file.name}`, d);
    }
    const up = await call(
      'POST',
      `${upload}/repos/${o.owner}/${o.repo}/releases/${release.id}/assets?name=${encodeURIComponent(file.name)}`,
      file.data,
      { 'Content-Type': file.contentType, 'Content-Length': String(file.data.byteLength) },
    );
    if (!up.ok) await fail(`No pude subir ${file.name}`, up);
    urls.push(`https://github.com/${o.owner}/${o.repo}/releases/download/${o.tag}/${file.name}`);
    o.log?.(`Subido ${file.name} (${(file.data.byteLength / 1024).toFixed(0)} KB)`);
  }
  return { releaseId: release.id, urls };
}
