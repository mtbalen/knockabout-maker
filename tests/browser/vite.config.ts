import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'

// The page that replays every scenario inside a real browser. It is a production build,
// so it also shows that minifying does not change the arithmetic.
export default defineConfig({
  root: fileURLToPath(new URL('./page', import.meta.url)),
  base: './',
  build: { outDir: '../dist', emptyOutDir: true, target: 'es2024' },
  preview: { port: Number(process.env.TEST_PORT ?? 4179), strictPort: true, host: '127.0.0.1' },
})
