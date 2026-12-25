// A site as GitHub Pages is: files under /Knockabout/, and no headers of ours. It can be switched off, lose a file, and
// publish more releases into the same folder, as whoever keeps a copy of their own does.
import { createHash } from 'node:crypto'
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import type { AddressInfo, Socket } from 'node:net'
import { tmpdir } from 'node:os'
import { extname, join } from 'node:path'

const BUILT = join(import.meta.dirname, '../shell/dist')
const TYPES: Record<string, string> = {
  ...{ '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png' },
  ...{ '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.wasm': 'application/wasm' },
  '.webmanifest': 'application/manifest+json',
  ...{ '.json': 'application/json', '.webp': 'image/webp', '.mp3': 'audio/mpeg', '.wav': 'audio/wav' },
}
const shaOf = (bytes: string | Buffer) => createHash('sha256').update(bytes).digest('hex')

export interface Site {
  url: string
  /** Pulls the plug: also of what is open. */
  off(): Promise<void>
  on(): Promise<void>
  lose(path: RegExp | null): void
  /** How often a lost file was asked for. */
  missed(): number
  /** The next release, written over the files that are there. It differs in its page, which then says its number. */
  publish(): Promise<void>
  /** As it was before Knockabout stored anything: a page and no worker. */
  beforeOffline(): Promise<void>
  remove(): Promise<void>
}
interface Options {
  /** As if the sample games had more than 2 MB. */
  large?: boolean
}
export async function pages({ large = false }: Options = {}): Promise<Site> {
  let lost: RegExp | null = null
  let missed = 0
  let number = 1
  const folder = await mkdtemp(join(tmpdir(), 'knockabout-pages-'))
  const at = (path: string) => join(folder, path)
  await cp(BUILT, folder, { recursive: true })
  // Whoever updates a folder without emptying it leaves files of older releases there.
  await writeFile(at('assets/index-0ld0ld00.js'), 'throw new Error("An old file was loaded.")')
  await writeFile(at('samples/withdrawn.knock'), 'old')
  const page = await readFile(at('index.html'), 'utf8')
  const worker = await readFile(at('sw.js'), 'utf8')
  const pageOf = (release: number) =>
    release === 1 ? page : page.replace('</head>', `<meta name="release" content="${release}"></head>`)
  const write = async () => {
    const listed = worker
      .replace(shaOf(page), shaOf(pageOf(number)))
      .replace(/(version\\?":\\?")[0-9a-f]{16}/, `$1${String(number).padStart(16, 'f')}`)
    const sized = listed.replace(/(when\\?":\\?")soon/g, '$1asked')
    if (listed === worker || sized === listed) throw new Error('The list in sw.js was not found.')
    await writeFile(at('index.html'), pageOf(number))
    await writeFile(at('sw.js'), large ? sized : listed)
  }
  await write()
  const sockets = new Set<Socket>()
  const server = createServer((request, answer) => {
    const { pathname } = new URL(request.url ?? '/', 'http://x')
    const path = pathname.replace(/^\/Knockabout\//, '') || 'index.html'
    const gone = () => {
      missed += 1
      answer.writeHead(404).end()
    }
    if (!pathname.startsWith('/Knockabout/') || path.includes('..') || lost?.test(path)) {
      gone()
      return
    }
    readFile(at(path)).then(
      (bytes) =>
        answer
          .writeHead(200, { 'content-type': TYPES[extname(path)] ?? 'application/octet-stream' })
          .end(bytes),
      gone,
    )
  })
  server.on('connection', (socket) => {
    sockets.add(socket)
    socket.on('close', () => sockets.delete(socket))
  })
  const listen = (port: number) => new Promise<void>((done) => server.listen(port, '127.0.0.1', done))
  await listen(0)
  const { port } = server.address() as AddressInfo
  return {
    url: `http://127.0.0.1:${port}/Knockabout/`,
    off: () =>
      new Promise<void>((done) => {
        // An error means that it is off already.
        server.close(() => done())
        for (const socket of sockets) socket.destroy()
      }),
    on: () => listen(port),
    lose(path) {
      lost = path
      missed = 0
    },
    missed: () => missed,
    async publish() {
      number += 1
      await write()
    },
    beforeOffline: () => rm(at('sw.js')),
    remove: () => rm(folder, { recursive: true, force: true }),
  }
}
