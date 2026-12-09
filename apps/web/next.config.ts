import type { NextConfig } from 'next';

const exporting = process.env.NEXT_EXPORT === '1';

const config: NextConfig = {
  // Para la app de escritorio la web se exporta como archivos estáticos (`apps/web/out`) y va dentro del webview de Tauri.
  ...(exporting ? { output: 'export' as const, images: { unoptimized: true } } : {}),
  reactStrictMode: true,
  // El indicador de Next en dev se pegaba al botón de abajo de la barra lateral.
  devIndicators: false,
  // Abrir la app como http://127.0.0.1:3000 (la URL que imprime el server) disparaba el aviso de "cross origin" de Next en dev (el "1 Issue").
  allowedDevOrigins: ['127.0.0.1', 'localhost'],
  // El lint corre desde la raíz del monorepo (pnpm lint).
  eslint: { ignoreDuringBuilds: true },
  // @lolcoach/shared se consume como TypeScript fuente.
  transpilePackages: ['@lolcoach/shared'],
};

export default config;
