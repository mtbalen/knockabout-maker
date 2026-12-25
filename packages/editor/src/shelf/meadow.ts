// A new game from the side begins on our grass, before our meadows. Without the library it begins on plain tiles, as
// before: starters.ts.
import type { ProjectDoc, Scene } from '@knockabout/model'
import { emptyMap, gridOf, type Painted, paintCells } from '../stage/index.ts'
import type { Keep } from '../things/make.ts'
import { setBackdrop } from './commands.ts'
import { bytesOf, contentsOf, loadLibrary } from './fetch.ts'
import { backdropParts, tilesetOf } from './make.ts'

const SET = 'grounds-side'
const [GROUND, SKY] = ['grounds-side-grassy-ground', 'grounds-side-sunny-meadows']
/** Longer than this, nobody waits for it after a click. */
const PATIENCE = 1000

async function pieces() {
  const [library, { items }] = await Promise.all([loadLibrary(), contentsOf(SET)])
  const [ground, sky] = [GROUND, SKY].map((id) => items.find((item) => item.id === id))
  if (!ground?.tileset || !sky) throw new Error('The library has no meadow.')
  await Promise.all([...ground.stored, ...sky.stored].map(bytesOf))
  return { library, ground: { ...ground, tileset: ground.tileset }, sky }
}
/** Fetches it while somebody is still looking at Home. */
export const warmMeadow = (): void => void pieces().catch(() => {})

/** Numbers of its tiles, which count from 1. */
const TOPS = [4, 4, 20, 5, 4, 20, 4, 21]
const EARTH = [1, 2, 1, 18, 1, 3, 1, 17, 19]
const [LEFT_WALL, RIGHT_WALL] = [7, 6]
const SOD = { from: 13, along: 14, to: 15 }
/** `steps`: rows of squares to jump on, each from its first column to its last. */
export async function onMeadow(
  project: ProjectDoc,
  steps: readonly { row: number; from: number; to: number }[],
  keep: Keep,
): Promise<ProjectDoc | null> {
  let timer: ReturnType<typeof setTimeout> | undefined
  const late = new Promise<null>((done) => {
    timer = setTimeout(done, PATIENCE, null)
  })
  // From here on it is all or nothing: a game never changes its ground after it was opened.
  const got = await Promise.race([pieces().catch(() => null), late])
  clearTimeout(timer)
  const [scene] = project.scenes
  const main = scene?.layers.find(({ fixed }) => !fixed)
  if (!got || !scene || !main) return null
  const around = { project, scene, sources: got.library.sources, session: keep }
  const { asset, tileset } = await tilesetOf(got.ground, around)
  const { thing, assets, layers, colour } = await backdropParts(got.sky, around)
  const { columns, rows } = gridOf(scene)
  const painted: Painted[] = []
  const paint = (column: number, row: number, tile: number) => painted.push([column, row, tile])
  const pick = (tiles: readonly number[], column: number, row: number) =>
    tiles[(column * 7 + row * 5) % tiles.length] as number
  const top = rows - 2
  for (let row = 0; row < rows; row++)
    for (let column = 0; column < columns; column++)
      if (row < top) {
        // Walls, or somebody would run off the end of the ground and fall for ever.
        if (column === 0) paint(column, row, LEFT_WALL)
        if (column === columns - 1) paint(column, row, RIGHT_WALL)
      } else {
        const isTop = row === top && column > 0 && column < columns - 1
        paint(column, row, pick(isTop ? TOPS : EARTH, column, row))
      }
  for (const { row, from, to } of steps)
    for (let column = from; column <= to; column++)
      paint(column, row, column === from ? SOD.from : column === to ? SOD.to : SOD.along)
  const tiles = paintCells(emptyMap(tileset.id, { columns, rows }), painted)
  const ready: ProjectDoc = {
    ...project,
    assets: [...project.assets, asset],
    tilesets: [...project.tilesets, tileset],
    scenes: project.scenes.map(
      (each): Scene =>
        each.id === scene.id
          ? { ...each, layers: each.layers.map((one) => (one.id === main.id ? { ...one, tiles } : one)) }
          : each,
    ),
  }
  return setBackdrop.run(ready, { scene: scene.id, backdrop: { thing, assets, layers, colour } })
}
