import type { NextConfig } from 'next';

/** Sitio 100 % estático (carpeta `out/`): carga rápida, sin servidor ni cookies. */
const config: NextConfig = {
  output: 'export',
  images: { unoptimized: true },
  trailingSlash: false,
  poweredByHeader: false,
};
export default config;
