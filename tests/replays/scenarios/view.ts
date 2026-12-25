// Belongs to V: packages/runtime/src/view. What view/ works out does not reach the world state by itself, except the
// camera and the pointer. These phases write its answers there, so that every browser must give the same ones.
import isoYard from '../../../packages/model/fixtures/iso-yard.json' with { type: 'json' }
import { type ProjectDoc, readTiles } from '../../../packages/model/src/index.ts'
import {
  chance,
  drawItemOf,
  isInView,
  layerOf,
  living,
  onGrid,
  sceneOf,
  setValue,
  spaceOf,
  type WorldFor,
} from '../../../packages/runtime/src/sim/core/index.ts'
import type { Phase } from '../../../packages/runtime/src/sim/core/step.ts'
import {
  blockItems,
  type DrawItem,
  drawOrder,
  type Faded,
  fadedScenery,
  fromView,
  groundUnder,
  pickAt,
  toScreen,
  visibleChunks,
  visibleItems,
} from '../../../packages/runtime/src/view/index.ts'
import { corePhases } from '../exerciser.ts'
import { project, type Scenario } from '../scenario.ts'

function crowdedYard(): ProjectDoc {
  const yard = structuredClone(project(isoYard))
  const [scene] = yard.scenes
  const tiles = scene?.layers[1]?.tiles
  if (!scene || !tiles) throw new Error('The yard has no tiles.')
  scene.values.push({ id: 'v_seen', name: 'Seen', type: 'text', start: '' })
  scene.rules = { items: [] }
  // Pillars, some with a gap in them, in every third cell.
  tiles.blocks = Array.from({ length: 256 }, (_, i) => i)
    .filter((i) => i % 3 === 0)
    .flatMap((i) => [0, 32, 80].slice(0, 1 + (i % 4)).map((at) => [i % 16, i >> 4, at, 3] as const))
    .map(([column, row, at, tile]) => [column, row, at, tile])
  const crates = scene.copies.filter(({ thing }) => thing === 't_crate' || thing === 't_sweeper')
  scene.copies.push(
    ...Array.from({ length: 40 }, (_, i) => ({
      ...(crates[i % crates.length] as (typeof crates)[number]),
      ...{ id: `c_more${i}`, x: 12.5 * i, y: (i * 137) % 512, height: (i % 4) * 16 },
    })),
  )
  return yard
}

function moveCopies(world: WorldFor<'traits'>): void {
  for (const copy of world.copies) {
    if (copy.serial % 2 === 0) continue
    copy.x = onGrid(copy.x + 6 * chance(world, 'traits') - 3)
    copy.y = onGrid(copy.y + 6 * chance(world, 'traits') - 3)
  }
}
function finishMoving(world: WorldFor<'traits'>): void {
  const { view } = sceneOf(world)
  const place = { x: (world.step * 3) % 512, y: (world.step * 5) % 512 }
  world.camera = toScreen(view, place, 0)
}
function runRules(world: WorldFor<'rules'>): void {
  const { view, layers } = sceneOf(world)
  const camera = { ...world.camera, ...world.game.project.viewSize }
  const { pointer } = world.input
  const blocks: DrawItem[] = layers.flatMap((layer, i) => {
    const tiles = readTiles(world.game.index, layer)
    return tiles ? blockItems(view, tiles, i) : []
  })
  const copies: DrawItem[] = living(world)
    .filter((copy) => spaceOf(layerOf(world, copy) as never) === 'ground')
    .map((copy) => ({
      ...drawItemOf(world, copy),
      ...{ keepInSight: copy.serial === 1, mayFade: copy.serial % 3 === 0 },
    }))
  const items = [...blocks, ...copies]
  const drawn = drawOrder(view, visibleItems(items, camera))
  const faded: Faded = fadedScenery(view, drawn)
  const under = pickAt(view, items, fromView(pointer, camera, camera))
  const numbers = (list: Iterable<number>) => [...list].join(' ')
  const seen = [
    numbers(drawn.map(({ order }) => order)),
    numbers(faded.keys()),
    numbers(under.map(({ order }) => order)),
    numbers(Object.values(groundUnder(view, pointer, camera, 16))),
    numbers(visibleChunks(view, camera, { columns: 16, rows: 16 }, 112, 4).flatMap((c) => Object.values(c))),
    numbers(living(world).map((copy) => Number(isInView(world, copy)))),
  ]
  setValue(world, 'v_seen', seen.join('|'))
}
const mine: Record<string, Phase['run']> = { moveCopies, finishMoving, runRules }
/** Only sim/core's phases and these, so that a change in rules, collision or traits does not move the hashes. */
const phases = (): Phase[] => corePhases().map((phase) => ({ ...phase, run: mine[phase.name] ?? phase.run }))

export const view: Scenario[] = [
  { name: 'crowded yard, seen from everywhere', project: crowdedYard(), seed: 6, steps: 300, phases },
]
