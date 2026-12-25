// Makes the page of the Play frame: one HTML text with everything in it, because a sandboxed frame can load nothing
// (06 section 8). The editor imports it as `@knockabout/player/page`, and must allow its two hashes in its own
// policy, which a `srcdoc` frame inherits.
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { build, type Plugin, type Rolldown } from 'vite'

const here = (path: string) => fileURLToPath(new URL(path, import.meta.url))
const NAME = '@knockabout/player/page'

export interface PlayerPage {
  html: string
  /** For the editor's policy: `'sha256-…'`. */
  scriptHash: string
  styleHash: string
}
const hashOf = (text: string) => `'sha256-${createHash('sha256').update(text).digest('base64')}'`

/** Any page around a script and a style. Tests put a hostile script in it. */
export function playerPage(script: string, style: string): PlayerPage {
  // Inside a script element, only these two could end it or change how it is read.
  const safe = script.replaceAll(/<\/(script)/gi, '<\\/$1').replaceAll('<!--', '<\\!--')
  const [scriptHash, styleHash] = [hashOf(safe), hashOf(style)]
  const policy = [
    "default-src 'none'",
    `script-src ${scriptHash}`,
    `style-src ${styleHash}`,
    'img-src blob: data:',
    'media-src blob:',
    'font-src blob:',
    "base-uri 'none'",
    "form-action 'none'",
  ].join('; ')
  const html = [
    '<!doctype html><html lang="en-GB"><head>',
    `<meta http-equiv="Content-Security-Policy" content="${policy}">`,
    `<meta charset="utf-8"><title>Game</title><style>${style}</style></head><body>`,
    '<canvas tabindex="0" role="application" aria-label="Game"></canvas><div class="speech"></div>',
    `<script type="module">${safe}</script></body></html>`,
  ].join('')
  return { html, scriptHash, styleHash }
}

async function make(): Promise<PlayerPage> {
  const made = (await build({
    configFile: false,
    root: here('..'),
    logLevel: 'warn',
    define: { 'process.env.NODE_ENV': '"production"' },
    build: {
      write: false,
      target: 'es2024',
      modulePreload: false,
      rolldownOptions: { input: here('../src/main.ts'), output: { format: 'es', codeSplitting: false } },
    },
  })) as Rolldown.RolldownOutput
  const [chunk, ...more] = made.output
  if (more.length > 0 || chunk.imports.length > 0) throw new Error('The player must be one file.')
  const styles = ['page.css', 'ending.css'].map((name) => readFile(here(`../src/${name}`), 'utf8'))
  return playerPage(chunk.code, (await Promise.all(styles)).join(''))
}

/** The plugin, and the page for whoever writes the policy. It is built once. */
export function playerPlugin(): Plugin & { page(): Promise<PlayerPage> } {
  let made: Promise<PlayerPage> | null = null
  const page = () => {
    made ??= make()
    return made
  }
  return {
    name: 'knockabout-player',
    enforce: 'pre',
    page,
    resolveId: (id) => (id === NAME ? `\0${NAME}` : null),
    async load(id) {
      if (id !== `\0${NAME}`) return null
      return `export const PAGE = ${JSON.stringify((await page()).html)}`
    },
  }
}
