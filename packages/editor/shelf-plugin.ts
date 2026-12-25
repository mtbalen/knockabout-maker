// Puts the library that tools/shelf has built, shelf/built/, beside the editor as shelf/. A file there is fetched when
// somebody first uses it: src/shelf/fetch.ts.
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { extname, join, relative, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { Plugin } from 'vite'

const BUILT = fileURLToPath(new URL('../../shelf/built', import.meta.url))
const TYPES: Record<string, string> = {
  ...{ '.json': 'application/json', '.webp': 'image/webp', '.png': 'image/png' },
  ...{ '.mp3': 'audio/mpeg', '.wav': 'audio/wav' },
}
const names = () =>
  readdirSync(BUILT, { recursive: true, encoding: 'utf8' })
    .map((path) => join(BUILT, path))
    .filter((path) => extname(path) in TYPES && statSync(path).isFile())
    .map((path) => ({ path, name: relative(BUILT, path).split(sep).join('/') }))
    .toSorted((a, b) => (a.name < b.name ? -1 : 1))

export const shelfPlugin = (): Plugin => ({
  name: 'knockabout-shelf',
  configureServer(server) {
    server.middlewares.use('/shelf', (request, answer, next) => {
      const wanted = (request.url ?? '').replace(/^\/|\?.*$/g, '')
      const found = names().find(({ name }) => name === wanted)
      if (!found) return next()
      answer.setHeader('content-type', TYPES[extname(found.path)] ?? 'application/octet-stream')
      answer.end(readFileSync(found.path))
    })
  },
  generateBundle() {
    for (const { path, name } of names())
      this.emitFile({ type: 'asset', fileName: `shelf/${name}`, source: readFileSync(path) })
  },
})
