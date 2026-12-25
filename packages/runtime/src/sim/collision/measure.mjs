// How long collision takes on a tile map of 500 x 200. About half a minute. Run: node packages/runtime/src/sim/collision/measure.mjs
// Spec 03 section 10 allows the whole simulation 4 ms a step, with 1,000 moving Copies of 2,000.
import { noInput } from '../core/input.ts'
import { newGame, newWorld, standardPhases, stepWorld } from '../core/step.ts'
import { sweep } from './index.ts'
import { roomProject } from './testing.ts'

let seed = 1
const random = () => {
  seed = (seed * 48271) % 2147483647
  return seed / 2147483647
}
const [columns, rows, tile] = [500, 200, 32]
const map = Array.from({ length: rows }, () =>
  Array.from({ length: columns }, () => (random() < 0.12 ? '#' : random() < 0.03 ? '-' : '.')).join(''),
)
const things = {
  walker: { box: [-8, -16, 16, 16], tall: 24 },
  ball: { circle: [0, 0, 6], tall: 12 },
  car: { circle: [0, 0, 10], tall: 16, traits: { car: {} } },
  crate: { box: [0, 0, 24, 24], tall: 24, traits: { solid: {} } },
  lift: { box: [0, 0, 48, 8], tall: 8, traits: { solid: {}, pathFollower: {} } },
  coin: { circle: [0, 0, 6], tall: 4 },
}
const movers = ['walker', 'ball', 'car', 'walker', 'ball']
const still = ['crate', 'coin', 'coin', 'crate', 'crate', 'coin', 'coin', 'crate', 'crate', 'coin']

function measure(name, { view = 'flat', moving, standing, lifts = 0, spread = 1, speed = 200 }) {
  const place = () => [random() * columns * tile * spread, random() * rows * tile * spread]
  const copies = [
    ...Array.from({ length: moving }, (_, i) => [movers[i % 5], ...place()]),
    ...Array.from({ length: standing }, (_, i) => [still[i % 10], ...place()]),
    ...Array.from({ length: lifts }, () => ['lift', ...place()]),
  ]
  const groups = { movers: ['walker', 'ball', 'car'], still: ['crate', 'coin'] }
  const asks = [
    ['copy.touches', 'g_movers', 'g_movers'],
    ['copy.isTouching', 'g_movers', 'g_still'],
  ]
  const project = roomProject({
    view,
    map,
    tile,
    things,
    copies,
    groups,
    asks,
    width: columns * tile,
    height: rows * tile,
  })
  const world = newWorld(newGame(project), { seed: 1 })
  const times = {}
  // No trait moves these, so sim/traits would stop them: their speeds are kept here.
  const speeds = new Map()
  const move = (w) => {
    for (const copy of w.copies) {
      const own = speeds.get(copy.serial)
      if (own) [copy.vx, copy.vy] = own
      if (copy.thing === 't_lift') copy.x += w.step % 60 < 30 ? 1 : -1
      if (copy.vx === 0 && copy.vy === 0) continue
      let [dx, dy] = [copy.vx / 60, copy.vy / 60]
      const ball = copy.thing === 't_ball'
      for (let i = 0; i < (ball ? 4 : 1) && (dx !== 0 || dy !== 0); i++) {
        const end = sweep(
          w,
          copy,
          { dx, dy, dh: 0 },
          { mode: ball ? 'path' : 'axes', edges: [0, 90, 180, 270] },
        )
        copy.x = end.x
        copy.y = end.y
        const left = 1 - (end.hits[0]?.time ?? 1)
        for (const { side } of end.hits) {
          if (side === 0 || side === 180) copy.vx = -copy.vx
          else copy.vy = -copy.vy
        }
        dx = (copy.vx / 60) * left
        dy = (copy.vy / 60) * left
      }
      speeds.set(copy.serial, [copy.vx, copy.vy])
    }
  }
  const phases = standardPhases().map((phase) => {
    const run = phase.name === 'moveCopies' ? move : phase.run
    if (!['fitShapes', 'moveCopies', 'partCars', 'findContacts'].includes(phase.name)) return phase
    times[phase.name] = []
    return {
      ...phase,
      run: (w, input) => {
        const from = performance.now()
        run(w, input)
        times[phase.name].push(performance.now() - from)
      },
    }
  })
  let contacts = 0
  const problems = new Set()
  for (let i = 0; i < 250; i++) {
    if (i === 1) {
      for (const copy of world.copies.slice(0, moving)) {
        speeds.set(copy.serial, [(random() - 0.5) * 2 * speed, (random() - 0.5) * 2 * speed])
      }
    }
    if (i === 70) for (const list of Object.values(times)) list.length = 0
    stepWorld(world, noInput(), phases)
    contacts += world.contacts.touching.length / 250
    for (const { code } of world.diagnostics) problems.add(code)
  }
  const at = (list, part) => list.sort((a, b) => a - b)[Math.floor(list.length * part)].toFixed(2)
  const all = times.fitShapes.map((_, i) =>
    Object.values(times).reduce((sum, list) => sum + (list[i] ?? 0), 0),
  )
  const parts = Object.entries(times).map(([phase, list]) => `${phase} ${at([...list], 0.5)}`)
  console.log(
    `${name}: median ${at([...all], 0.5)} ms, 99th percentile ${at([...all], 0.99)} ms (${parts.join(', ')}); ${contacts.toFixed(0)} contacts`,
    ...problems,
  )
}
measure('warm up', { moving: 500, standing: 500 })
measure('1,000 moving', { moving: 1000, standing: 0 })
measure('standard load: 1,000 moving of 2,000', { moving: 1000, standing: 1000 })
measure('the same, isometric', { moving: 1000, standing: 1000, view: 'isometric' })
measure('the same in a sixteenth of the map', { moving: 1000, standing: 1000, spread: 0.25 })
measure('the same with 100 lifts', { moving: 1000, standing: 900, lifts: 100 })
measure('the same at 6,000 px/s', { moving: 1000, standing: 1000, speed: 6000 })
measure('5,000: 1,000 moving, 4,000 still', { moving: 1000, standing: 4000 })
measure('5,000, all moving', { moving: 5000, standing: 0 })
measure('5,000, all moving in a sixteenth of the map', { moving: 5000, standing: 0, spread: 0.25 })
measure('5,000: 4,000 moving, 1,000 lifts', { moving: 4000, standing: 0, lifts: 1000 })
