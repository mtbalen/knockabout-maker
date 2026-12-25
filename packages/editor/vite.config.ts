import { fileURLToPath } from 'node:url'
import { gamePartsPlugin } from '@knockabout/exporter/build'
import { type PlayerPage, playerPlugin } from '@knockabout/player/build'
import { defineConfig, type Plugin } from 'vite'
import { offlinePlugin, WORKER } from './offline-plugin.ts'
import { samplesPlugin } from './samples-plugin.ts'
import { shelfPlugin } from './shelf-plugin.ts'

const here = (path: string) => fileURLToPath(new URL(path, import.meta.url))

// Spec 06 section 8. GitHub Pages cannot send headers, so the policy is a tag, the first thing in <head>.
// Play's frame inherits it, so it allows the player's one script and one style, by their hashes.
const policyFor = ({ scriptHash, styleHash }: PlayerPage) =>
  [
    "default-src 'none'",
    `script-src 'self' 'wasm-unsafe-eval' ${scriptHash}`,
    `style-src 'self' ${styleHash}`,
    "img-src 'self' blob: data:",
    "media-src 'self' blob:",
    "font-src 'self' blob:",
    "connect-src 'self' blob: data:",
    "worker-src 'self'",
    "manifest-src 'self'",
    "frame-src 'self'",
    "base-uri 'none'",
    "form-action 'none'",
  ].join('; ')

/** Only in the built page: Vite's dev server adds inline styles and scripts of its own. */
const player = playerPlugin()
const policy = (): Plugin => ({
  name: 'knockabout-policy',
  apply: 'build',
  transformIndexHtml: {
    order: 'post',
    handler: async () => [
      {
        tag: 'meta',
        attrs: { 'http-equiv': 'Content-Security-Policy', content: policyFor(await player.page()) },
        injectTo: 'head-prepend',
      },
    ],
  },
})

// `--mode test` also builds the page that shows every shared control.
export default defineConfig(({ mode }) => ({
  root: here('.'),
  // Relative, so that it runs from any folder: 06 section 7.
  base: './',
  plugins: [player, gamePartsPlugin(), samplesPlugin(), shelfPlugin(), policy(), offlinePlugin()],
  build: {
    outDir: here(mode === 'test' ? '../../tests/shell/dist' : './dist/app'),
    emptyOutDir: true,
    target: 'es2024',
    // Fonts stay files, so that the page is small and the policy needs no data: fonts.
    assetsInlineLimit: 0,
    rolldownOptions: {
      input: {
        index: here('./index.html'),
        ...(mode === 'test' ? { controls: here('./controls.html') } : {}),
        worker: here('./src/offline/worker.ts'),
      },
      output: {
        // The browser looks for a worker under the same name each time.
        entryFileNames: ({ name }) => (name === 'worker' ? WORKER : 'assets/[name]-[hash].js'),
      },
    },
  },
  preview: { port: Number(process.env.TEST_PORT ?? 4181), strictPort: true, host: '127.0.0.1' },
}))
