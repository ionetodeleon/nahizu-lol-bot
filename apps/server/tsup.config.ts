import { defineConfig } from 'tsup';

export default defineConfig({
  entry: ['src/index.ts'],
  format: ['esm'],
  target: 'node22',
  platform: 'node',
  clean: true,
  sourcemap: true,
  // El paquete compartido se consume como TS fuente: se incluye en el bundle.
  noExternal: ['@lolcoach/shared'],
});
