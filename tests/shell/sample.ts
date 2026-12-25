// Two small games for "Take one apart", as a build for the public gets large ones: samples-plugin.ts.
import { mkdirSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { writeKnock } from '@knockabout/format'
import type { ProjectDoc } from '@knockabout/model'
import { assetFor, png } from '../../packages/format/src/testing.ts'
import moth from '../../packages/model/fixtures/tiny-moth-supper.json' with { type: 'json' }

const project = structuredClone(moth) as unknown as ProjectDoc
const files = new Map<string, Uint8Array<ArrayBuffer>>()
for (const [i, { id, name, width = 1, height = 1 }] of project.assets.entries()) {
  const bytes = png(width, height, 90 + 50 * i)
  project.assets[i] = {
    ...(await assetFor(id, bytes, 'png', { name, width, height })),
    ...(i === 0 && { author: 'Ada Painter' }),
  }
  files.set(project.assets[i].file, bytes)
}
const folder = fileURLToPath(new URL('../dist/', import.meta.url))
mkdirSync(folder, { recursive: true })
// The others stand in for large ones, which have a place of their own: their names are those of their files.
for (const [name, title] of [
  ['small-supper', 'Small Supper'],
  ['six-loose-bolts', 'Six Loose Bolts'],
  ['the-ninth-loaf', 'The Ninth Loaf'],
] as const) {
  const made = await writeKnock({ project: { ...project, title }, assets: files, app: '0.0.0' })
  if (!made.ok) throw new Error(made.detail)
  writeFileSync(`${folder}${name}.knock`, made.file)
}
