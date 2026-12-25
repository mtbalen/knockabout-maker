import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'

export default defineConfig({
  root: fileURLToPath(new URL('./page', import.meta.url)),
  base: './',
  build: {
    outDir: fileURLToPath(new URL('../../dist/browser-render', import.meta.url)),
    emptyOutDir: true,
    target: 'es2024',
  },
  // As strict as the Play frame: spec 06. PixiJS may not build functions from text.
  preview: {
    port: Number(process.env.TEST_PORT ?? 4191),
    strictPort: true,
    host: '127.0.0.1',
    headers: {
      'Content-Security-Policy':
        "default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; img-src blob: data:; font-src blob: data:; connect-src 'self'",
    },
  },
})
