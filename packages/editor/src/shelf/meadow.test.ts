// What a new game from the side begins on, when the library is there and when it is not.
import { readFileSync } from 'node:fs'
import { newProject, validate } from '@knockabout/model'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { newScene } from '../shell/starters.ts'

const built = new URL('../../../../shelf/built/', import.meta.url)
const STEPS = [{ row: 8, from: 5, to: 7 }]
const files = new Set<string>()
const keep = {
  addAsset: async (_: Uint8Array, sha = '') => {
    files.add(sha)
    return sha
  },
}
function empty() {
  const base = newProject('p_meadow', 'Meadow')
  const scene = newScene('Scene 1', 'flat', base.viewSize)
  return { ...base, scenes: [scene], firstScene: scene.id }
}
beforeEach(() => {
  files.clear()
  // What was asked for is remembered in the module, so each test begins with a new one.
  vi.resetModules()
  vi.stubGlobal('document', { baseURI: 'https://game.test/' })
})
afterEach(() => vi.unstubAllGlobals())

test('when the library is slow, nobody waits long, and nothing is half done', async () => {
  vi.stubGlobal('fetch', () => new Promise(() => {}))
  const { onMeadow } = await import('./meadow.ts')
  const from = performance.now()
  expect(await onMeadow(empty(), STEPS, keep)).toBeNull()
  expect(performance.now() - from).toBeLessThan(2500)
  expect(files.size).toBe(0)
})
test('grass to stand on, a sod to jump through, walls at both ends, and meadows behind', async () => {
  vi.stubGlobal('fetch', async (url: string) => {
    const [, path = ''] = url.split('/shelf/')
    return new Response(readFileSync(new URL(path, built)))
  })
  const { onMeadow } = await import('./meadow.ts')
  const { decodeCells } = await import('@knockabout/model')
  const project = await onMeadow(empty(), STEPS, keep)
  if (!project) throw new Error('no meadow')
  expect(validate(project).findings).toEqual([])
  expect(project.tilesets.map(({ name }) => name)).toEqual(['Grassy ground'])
  expect(project.things.map(({ name }) => name)).toEqual(['Sunny meadows'])
  for (const { file } of project.assets) expect(files.has(file.replace(/^assets\/|\.\w+$/g, ''))).toBe(true)
  const [scene] = project.scenes
  const tiles = scene?.layers.find((layer) => layer.tiles)?.tiles
  if (!tiles) throw new Error('no ground')
  const cells = decodeCells(tiles.cells) as ArrayLike<number>
  const shapeAt = (column: number, row: number) =>
    project.tilesets[0]?.tiles[(cells[row * tiles.columns + column] ?? 0) - 1]?.shape ?? null
  expect([4, 5, 7, 8].map((column) => shapeAt(column, 8))).toEqual([null, 'ledge', 'ledge', null])
  expect([0, 19].map((column) => shapeAt(column, 0))).toEqual(['full', 'full'])
  for (let column = 0; column < tiles.columns; column++) expect(shapeAt(column, tiles.rows - 1)).toBe('full')
})
