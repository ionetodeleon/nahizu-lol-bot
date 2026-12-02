'use client';

import { useEffect } from 'react';

/** Registra el service worker solo cuando se puede (HTTPS o localhost) y fuera de la app de escritorio. */
export function RegisterSW() {
  useEffect(() => {
    if (!('serviceWorker' in navigator) || !window.isSecureContext) return;
    if (/tauri/i.test(window.location.hostname) || window.location.protocol === 'tauri:') return;
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  }, []);
  return null;
}
