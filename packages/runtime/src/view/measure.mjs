// How long sorting, picking and fading take with 1,000 moving Copies among 5,000 blocks. About ten seconds.
// Run: node packages/runtime/src/view/measure.mjs
import { blockItems, drawOrder, fadedScenery, outline, pickAt, visibleItems } from './index.ts'

let seed = 7
const random = () => {
  seed = (seed * 48271) % 2147483647
  return seed / 2147483647
}
const G = 32
const view = { kind: 'isometric', tile: { width: G, height: G } }
const tileset = { tileWidth: 256, tileHeight: 256, density: 4, tiles: [16, 32].map((height) => ({ height })) }

/** Stacks of one to four, some with a gap, scattered over a square of `side` cells. */
function blocksOver(side) {
  const cells = Array.from({ length: side * side }, (_, i) => i)
  for (let i = cells.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    ;[cells[i], cells[j]] = [cells[j], cells[i]]
  }
  const blocks = []
  for (const cell of cells) {
    let at = 0
    for (let left = 1 + Math.floor(random() * 4); left > 0 && blocks.length < 5000; left--) {
      const tile = 1 + Math.floor(random() * 2)
      if (random() < 0.1) at += 48
      blocks.push([cell % side, Math.floor(cell / side), at, tile])
      at += 16 * tile
    }
  }
  return blocks.sort((a, b) => a[1] - b[1] || a[0] - b[0] || a[2] - b[2])
}
const copiesOver = (width) =>
  Array.from({ length: 1000 }, () => ({
    x: random() * width,
    y: random() * width,
    height: random() < 0.2 ? random() * 60 : 0,
    vx: random() * 4 - 2,
    vy: random() * 4 - 2,
  }))
const itemOf = ({ x, y, height }, i) => {
  const box = { x0: x - 8, y0: y - 8, x1: x + 8, y1: y + 8, z0: height, z1: height + 32 }
  const o = outline(view, box)
  const picture = { x0: o.x0 - 8, y0: o.y0 - 12, x1: o.x1 + 8, y1: o.y1 }
  const common = { kind: 'copy', order: i + 1, layer: 0, space: 'ground', z: 0, shape: 'box' }
  return { ...common, box, picture }
}
function measure(name, frames, run) {
  const taken = []
  for (let i = 0; i < frames * 1.25; i++) {
    const from = performance.now()
    run(i)
    if (i >= frames / 4) taken.push(performance.now() - from)
  }
  taken.sort((a, b) => a - b)
  const at = (part) => taken[Math.floor(taken.length * part)].toFixed(2)
  console.log(`  ${name}: median ${at(0.5)} ms, 99th percentile ${at(0.99)} ms`)
}

for (const side of [72, 150]) {
  const width = side * G
  const tiles = { tileset, columns: side, rows: side, cells: [], blocks: blocksOver(side) }
  const copies = copiesOver(width)
  const still = blockItems(view, tiles, 0)
  const now = () => [...blockItems(view, tiles, 0), ...copies.map(itemOf)]
  const move = () => {
    for (const copy of copies) {
      copy.x = (copy.x + copy.vx + width) % width
      copy.y = (copy.y + copy.vy + width) % width
    }
  }
  const camera = (i) => ({ x: 200 * Math.sin(i / 50), y: width / 2 + i / 4, width: 640, height: 360 })
  const shown = visibleItems(now(), camera(0))
  const stood = shown.filter(({ kind }) => kind === 'block').length
  console.log(`${still.length} blocks and 1,000 Copies over ${side} x ${side} cells.`)
  console.log(`In a 640 x 360 view: ${stood} blocks, ${shown.length - stood} Copies.`)
  measure('move, make items, cull and sort the view', 600, (i) => {
    move()
    drawOrder(view, visibleItems(now(), camera(i)))
  })
  measure('sort the view only', 600, () => drawOrder(view, shown))
  measure('sort all 6,000', 150, (i) => {
    if (i % 10 === 0) move()
    drawOrder(view, now())
  })
  let faded
  const drawn = drawOrder(view, shown)
  for (const item of drawn.filter(({ kind }) => kind === 'copy').slice(0, 5)) item.keepInSight = true
  measure('fading for five Copies', 600, () => {
    faded = fadedScenery(view, drawn, faded)
  })
  const all = now()
  measure('pick among all 6,000', 600, (i) => pickAt(view, all, camera(i)))
}

// Far more than anyone could play with: the case that spec 03 measured at 16 ms.
const crowd = Array.from({ length: 2000 }, (_, i) => {
  const [sx, sy] = [random() * 640, random() * 360]
  return itemOf({ x: sy + sx / 2, y: sy - sx / 2, height: 0 }, i)
})
console.log('2,000 Copies in one 640 x 360 view.')
measure('sort', 200, () => drawOrder(view, crowd))
