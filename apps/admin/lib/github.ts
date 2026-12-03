import { env } from './env';

const API = 'https://api.github.com';

export type Fetch = typeof fetch;

async function gh<T>(
  path: string,
  init: RequestInit = {},
  doFetch: Fetch = fetch,
  token = env.githubToken,
): Promise<T | null> {
  if (!token) return null;
  const res = await doFetch(`${API}${path}`, {
    ...init,
    headers: {
      accept: 'application/vnd.github+json',
      authorization: `Bearer ${token}`,
      'x-github-api-version': '2022-11-28',
      'user-agent': 'nahizu-admin',
      ...(init.headers as Record<string, string> | undefined),
    },
    // Lecturas: se reutilizan 90 s (se invalidan con la etiqueta `gh` al lanzar algo desde el panel). Escrituras: nunca.
    ...((init.method ?? 'GET') === 'GET'
      ? { next: { revalidate: 90, tags: ['gh'] } }
      : { cache: 'no-store' as const }),
  });
  if (res.status === 204) return {} as T;
  if (!res.ok) throw new Error(`GitHub ${res.status} en ${path}`);
  return (await res.json()) as T;
}

export interface WorkflowRun {
  id: number;
  status: string;
  conclusion: string | null;
  createdAt: string;
  url: string;
  event: string;
  title: string;
}

export async function listRuns(
  workflow: string,
  repo = env.repo,
  doFetch: Fetch = fetch,
  token?: string,
): Promise<WorkflowRun[] | null> {
  const r = await gh<{
    workflow_runs: Array<{
      id: number;
      status: string;
      conclusion: string | null;
      created_at: string;
      html_url: string;
      event: string;
      display_title: string;
    }>;
  }>(`/repos/${repo}/actions/workflows/${workflow}/runs?per_page=8`, {}, doFetch, token);
  return (
    r?.workflow_runs.map((w) => ({
      id: w.id,
      status: w.status,
      conclusion: w.conclusion,
      createdAt: w.created_at,
      url: w.html_url,
      event: w.event,
      title: w.display_title,
    })) ?? null
  );
}

/** Lanza un workflow (`workflow_dispatch`) en `main`. Devuelve si GitHub lo aceptó. */
export async function dispatch(
  workflow: string,
  inputs: Record<string, string>,
  repo = env.repo,
  doFetch: Fetch = fetch,
  token?: string,
): Promise<boolean> {
  const r = await gh<object>(
    `/repos/${repo}/actions/workflows/${workflow}/dispatches`,
    { method: 'POST', body: JSON.stringify({ ref: 'main', inputs }) },
    doFetch,
    token,
  );
  return r !== null;
}

/** Archivo publicado en el repo de releases (público: no necesita token). */
export async function releaseJson<T>(
  tag: string,
  file: string,
  doFetch: Fetch = fetch,
): Promise<T | null> {
  try {
    const url =
      tag === 'latest'
        ? `https://github.com/${env.releasesRepo}/releases/latest/download/${file}`
        : `https://github.com/${env.releasesRepo}/releases/download/${tag}/${file}`;
    const res = await doFetch(url, { next: { revalidate: 120, tags: ['gh'] }, redirect: 'follow' });
    return res.ok ? ((await res.json()) as T) : null;
  } catch {
    return null;
  }
}
