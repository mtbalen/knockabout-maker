import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'

export default defineConfig({
  root: fileURLToPath(new URL('./page', import.meta.url)),
  base: './',
  resolve: { alias: { vitest: fileURLToPath(new URL('./page/vitest.ts', import.meta.url)) } },
  build: {
    outDir: fileURLToPath(new URL('../dist/browser', import.meta.url)),
    emptyOutDir: true,
    target: 'es2024',
  },
  preview: { port: Number(process.env.TEST_PORT ?? 4187), strictPort: true, host: '127.0.0.1' },
})
