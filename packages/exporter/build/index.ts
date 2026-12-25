// Builds the script and the style that go into every exported game, once, when the editor is built. The editor
// imports them as `@knockabout/exporter/parts`. Tools in Node call gameParts().
import { createHash } from 'node:crypto'
import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { build, type Plugin, type Rolldown } from 'vite'

const here = (path: string) => fileURLToPath(new URL(path, import.meta.url))
const NAME = '@knockabout/exporter/parts'

/** As in src/parts.ts, which cannot be imported: it throws. */
export interface GameParts {
  script: string
  scriptHash: string
  style: string
  styleHash: string
  programs: { title: string; text: string }[]
}
const hashOf = (text: string) => `'sha256-${createHash('sha256').update(text).digest('base64')}'`

/** Inside a script element, only these two could end it or change how it is read. */
export const safeScript = (script: string): string =>
  script.replaceAll(/<\/(script)/gi, '<\\/$1').replaceAll('<!--', '<\\!--')

/** The licence of every package whose code is in the script. A package without one stops the build. */
async function programsOf(modules: readonly string[]): Promise<GameParts['programs']> {
  const folders = new Set(
    modules.flatMap((id) => /^\0?(.*\/node_modules\/(?:@[^/]+\/)?[^/]+)\//.exec(id)?.[1] ?? []),
  )
  const programs = await Promise.all(
    [...folders].map(async (folder) => {
      const { name, license } = JSON.parse(await readFile(join(folder, 'package.json'), 'utf8')) as {
        name: string
        license?: string
      }
      const file = (await readdir(folder)).find((each) => /^licen[cs]e(\.\w+)?$/i.test(each))
      if (!file) throw new Error(`${name} has no licence file, and its code is in every exported game.`)
      const text = await readFile(join(folder, file), 'utf8')
      return { title: `${name} (${license})`, text: text.trim() }
    }),
  )
  const ours = await readFile(here('../../../LICENSE'), 'utf8')
  return [
    { title: 'Knockabout, which runs this game (MIT)', text: ours.trim() },
    ...programs.sort((a, b) => (a.title < b.title ? -1 : 1)),
  ]
}

async function make(): Promise<GameParts> {
  const made = (await build({
    configFile: false,
    root: here('..'),
    logLevel: 'warn',
    define: { 'process.env.NODE_ENV': '"production"' },
    build: {
      write: false,
      target: 'es2024',
      modulePreload: false,
      rolldownOptions: { input: here('../src/page/main.ts'), output: { format: 'es', codeSplitting: false } },
    },
  })) as Rolldown.RolldownOutput
  const [chunk, ...more] = made.output
  if (more.length > 0 || chunk.imports.length > 0) throw new Error('The game must be one file.')
  const script = safeScript(chunk.code)
  // The panel at the end of a game is the same as in the Play pane.
  const styles = [here('../src/page/style.css'), here('../../player/src/ending.css')]
  const style = (await Promise.all(styles.map((path) => readFile(path, 'utf8'))))
    .join('')
    .replace(/\s+/g, ' ')
    .trim()
  return {
    ...{ script, scriptHash: hashOf(script), style, styleHash: hashOf(style) },
    programs: await programsOf(chunk.moduleIds),
  }
}
let made: Promise<GameParts> | null = null
/** Built once. */
export function gameParts(): Promise<GameParts> {
  made ??= make()
  return made
}
export function gamePartsPlugin(): Plugin {
  return {
    name: 'knockabout-game-parts',
    enforce: 'pre',
    resolveId: (id) => (id === NAME ? `\0${NAME}` : null),
    async load(id) {
      return id === `\0${NAME}` ? `export const PARTS = ${JSON.stringify(await gameParts())}` : null
    },
  }
}
