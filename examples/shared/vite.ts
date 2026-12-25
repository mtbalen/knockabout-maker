import type { UserConfig } from 'vite'

/** Serves the game that make.ts made in this folder, for its tests. */
export const pageConfig = (here: string): UserConfig => ({
  root: here,
  build: { outDir: 'dist/site' },
  preview: { port: Number(process.env.TEST_PORT ?? 4179), strictPort: true, host: '127.0.0.1' },
})
