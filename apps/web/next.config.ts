import type { NextConfig } from 'next';

const config: NextConfig = {
  reactStrictMode: true,
  // El lint corre desde la raíz del monorepo (pnpm lint).
  eslint: { ignoreDuringBuilds: true },
  // @lolcoach/shared se consume como TypeScript fuente.
  transpilePackages: ['@lolcoach/shared'],
};

export default config;
