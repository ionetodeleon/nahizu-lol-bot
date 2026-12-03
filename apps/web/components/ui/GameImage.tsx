'use client';

import { useState } from 'react';

/**
 * Único componente para imágenes del juego (campeones, ítems, runas, fragmentos, hechizos, aumentos, emblemas, splash).
 * Nunca muestra una imagen rota: si falta la URL o falla la carga, dibuja un ícono genérico del mismo tamaño y deja el nombre en el tooltip.
 * Las URLs que fallaron se recuerdan (memoria + sessionStorage) para no volver a pedirlas en esta sesión; las que cargan las cachea el navegador
 * (Data Dragon y Community Dragon mandan `cache-control` largo; el webview de la app guarda su caché en disco).
 */

const KEY = 'nahizu:img-failed';
const failed = new Set<string>();
let loaded = false;

function loadFailed(): void {
  if (loaded) return;
  loaded = true;
  try {
    const raw = window.sessionStorage.getItem(KEY);
    if (raw) for (const u of JSON.parse(raw) as string[]) failed.add(u);
  } catch {
    /* sin sessionStorage: solo memoria */
  }
}

function remember(src: string): void {
  failed.add(src);
  try {
    window.sessionStorage.setItem(KEY, JSON.stringify([...failed].slice(-200)));
  } catch {
    /* ignorar */
  }
}

/** Ícono genérico (rombo con un signo de pregunta) para cuando no hay imagen. */
function Fallback({ alt, className }: { alt: string; className: string }) {
  return (
    <span
      role="img"
      aria-label={alt || 'Imagen no disponible'}
      title={alt || 'Imagen no disponible'}
      data-img-fallback=""
      className={`inline-grid shrink-0 place-items-center bg-panel2 text-dim ${className}`}
    >
      <svg
        viewBox="0 0 24 24"
        className="size-1/2 min-h-3 min-w-3"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        aria-hidden
      >
        <path d="M12 3l9 9-9 9-9-9 9-9z" />
        <path d="M9.8 10a2.3 2.3 0 114 1.4c-.7.6-1.8 1-1.8 2.1" strokeLinecap="round" />
        <circle cx="12" cy="16.6" r=".6" fill="currentColor" />
      </svg>
    </span>
  );
}

export function GameImage({
  src,
  alt,
  className = '',
  eager = false,
}: {
  src: string | null | undefined;
  /** Nombre para el tooltip y los lectores de pantalla (también si cae al ícono genérico). */
  alt: string;
  className?: string;
  eager?: boolean;
  /** Se ignora: el tooltip es siempre `alt`. */
  title?: string;
}) {
  const [bad, setBad] = useState(false);
  if (typeof window !== 'undefined') loadFailed();
  if (!src || bad || failed.has(src)) return <Fallback alt={alt} className={className} />;
  return (
    <img
      src={src}
      alt={alt}
      title={alt || undefined}
      loading={eager ? 'eager' : 'lazy'}
      decoding="async"
      draggable={false}
      className={className}
      onError={() => {
        remember(src);
        setBad(true);
      }}
    />
  );
}
