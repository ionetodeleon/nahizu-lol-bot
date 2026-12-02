'use client';

import { useEffect, useState } from 'react';
import { RELEASES_REPO, RELEASES_URL } from '@/lib/site';

/** Lleva al instalador de la última versión publicada (si la API de GitHub no responde, abre la página de releases). */
export function DownloadButton({ className = '' }: { className?: string }) {
  const [info, setInfo] = useState<{ url: string; version: string } | null>(null);
  useEffect(() => {
    let live = true;
    fetch(`https://api.github.com/repos/${RELEASES_REPO}/releases/latest`)
      .then((r) => (r.ok ? r.json() : null))
      .then(
        (
          j: {
            tag_name?: string;
            assets?: Array<{ name: string; browser_download_url: string }>;
          } | null,
        ) => {
          const exe =
            j?.assets?.find((a) => /\.exe$/i.test(a.name) && /setup|x64/i.test(a.name)) ??
            j?.assets?.find((a) => /\.exe$/i.test(a.name));
          if (live && exe && j?.tag_name)
            setInfo({ url: exe.browser_download_url, version: j.tag_name });
        },
      )
      .catch(() => {});
    return () => {
      live = false;
    };
  }, []);
  return (
    <a
      href={info?.url ?? RELEASES_URL}
      className={`inline-flex items-center justify-center gap-2 rounded-xl bg-accent px-7 py-4 text-lg font-bold text-bg shadow-[0_0_40px_-8px_var(--color-accent)] transition hover:brightness-110 ${className}`}
      data-testid="download"
    >
      <svg
        viewBox="0 0 24 24"
        className="size-5"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden
      >
        <path d="M12 3v12m0 0 5-5m-5 5-5-5M4 20h16" />
      </svg>
      Descargar gratis
      {info ? <span className="text-sm font-semibold opacity-70">{info.version}</span> : null}
    </a>
  );
}
