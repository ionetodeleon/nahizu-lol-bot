import type { NextConfig } from 'next';

const config: NextConfig = {
  reactStrictMode: true,
  // Abrir la app como http://127.0.0.1:3000 (la URL que imprime el server) disparaba el aviso de "cross origin" de Next en dev (el "1 Issue").
  allowedDevOrigins: ['127.0.0.1', 'localhost'],
  // El lint corre desde la raíz del monorepo (pnpm lint).
  eslint: { ignoreDuringBuilds: true },
  // @lolcoach/shared se consume como TypeScript fuente.
  transpilePackages: ['@lolcoach/shared'],
};

export default config;
