import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'

// The Rulebook on a page of its own, with a small stand-in for the shell: see page/main.tsx.
export default defineConfig({
  root: fileURLToPath(new URL('./page', import.meta.url)),
  base: './',
  build: { outDir: '../dist', emptyOutDir: true, target: 'es2024', assetsInlineLimit: 0 },
  preview: { port: Number(process.env.TEST_PORT ?? 4180), strictPort: true, host: '127.0.0.1' },
})
