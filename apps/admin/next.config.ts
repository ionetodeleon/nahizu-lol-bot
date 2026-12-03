import type { NextConfig } from 'next';

/**
 * Panel privado: corre en el servidor de Vercel (los tokens de GitHub y Upstash NUNCA llegan al navegador).
 * Reusa los módulos del proxy (`apps/proxy/src`): `externalDir` deja importar fuera de la carpeta y `extensionAlias`
 * resuelve sus imports `./x.js` hacia los `.ts`.
 */
const config: NextConfig = {
  poweredByHeader: false,
  experimental: { externalDir: true },
  webpack(cfg) {
    cfg.resolve.extensionAlias = { '.js': ['.ts', '.tsx', '.js'] };
    return cfg;
  },
  async headers() {
    return [
      {
        source: '/(.*)',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'Referrer-Policy', value: 'same-origin' },
          { key: 'X-Robots-Tag', value: 'noindex, nofollow' },
          { key: 'Cache-Control', value: 'no-store' },
        ],
      },
    ];
  },
};
export default config;
