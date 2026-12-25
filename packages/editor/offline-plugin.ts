// Finishes sw.js with the list of all files of this build, and adds what a browser needs to install the page as an app.
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import type { Plugin } from 'vite'
import { type OfflineFile, type Release, whenOf } from './src/offline/kept.ts'

export const WORKER = 'sw.js'
const MARK = '@@knockabout-release@@'
/** 06 section 9: what a first visit stores without being asked. */
const MOST = 10_000_000
const here = (path: string) => fileURLToPath(new URL(path, import.meta.url))
const ICONS = [180, 192, 512] as const

const MANIFEST = {
  name: 'Knockabout',
  short_name: 'Knockabout',
  description: 'Make your own games.',
  ...{ id: './', start_url: './', scope: './', display: 'standalone' },
  ...{ background_color: '#edf2f0', theme_color: '#14231e' },
  icons: ICONS.map((size) => ({
    ...{ src: `icons/${size}.png`, sizes: `${size}x${size}`, type: 'image/png', purpose: 'any maskable' },
  })),
}

const releaseOf = (files: readonly OfflineFile[]): Release => ({
  version: createHash('sha256')
    .update(files.map(({ path, sha }) => `${path} ${sha}\n`).join(''))
    .digest('hex')
    .slice(0, 16),
  files,
})

export const offlinePlugin = (): Plugin => ({
  name: 'knockabout-offline',
  apply: 'build',
  enforce: 'post',
  transformIndexHtml: () => [
    { tag: 'link', attrs: { rel: 'manifest', href: './manifest.webmanifest' }, injectTo: 'head' },
    { tag: 'link', attrs: { rel: 'apple-touch-icon', href: './icons/180.png' }, injectTo: 'head' },
  ],
  // At the start, or they would come too late for the list.
  buildStart() {
    const manifest = JSON.stringify(MANIFEST)
    this.emitFile({ type: 'asset', fileName: 'manifest.webmanifest', source: manifest })
    for (const size of ICONS) {
      const source = readFileSync(here(`./src/offline/icons/${size}.png`))
      this.emitFile({ type: 'asset', fileName: `icons/${size}.png`, source })
    }
  },
  generateBundle: {
    order: 'post',
    handler(_, bundle) {
      const worker = bundle[WORKER]
      if (worker?.type !== 'chunk') this.error(`${WORKER} was not built.`)
      if (worker.imports.length > 0) this.error(`${WORKER} must be one file, but it imports others.`)
      const files = Object.values(bundle)
        .filter((file) => file !== worker && !file.fileName.endsWith('.map'))
        .map((file): OfflineFile => {
          const bytes = Buffer.from(file.type === 'chunk' ? file.code : file.source)
          const path = file.fileName
          return {
            ...{ path, bytes: bytes.length, sha: createHash('sha256').update(bytes).digest('hex') },
            when: whenOf(path, bytes.length),
          }
        })
        .toSorted((a, b) => (a.path < b.path ? -1 : 1))
      const total = files.reduce((sum, { when, bytes }) => sum + (when === 'asked' ? 0 : bytes), 0)
      if (total > MOST) this.error(`A first visit would store ${total} bytes, and ${MOST} is the most.`)
      const release = JSON.stringify(JSON.stringify(releaseOf(files)))
      const parts = worker.code.split(new RegExp(`["'\`]${MARK}["'\`]`))
      if (parts.length !== 2) this.error(`${WORKER} has no single place for its list.`)
      worker.code = parts.join(release)
    },
  },
})
