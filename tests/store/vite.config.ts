import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'

export default defineConfig({
  root: fileURLToPath(new URL('./page', import.meta.url)),
  base: './',
  build: { outDir: '../dist', emptyOutDir: true, target: 'es2024' },
  preview: { port: Number(process.env.TEST_PORT ?? 4180), strictPort: true, host: '127.0.0.1' },
})
