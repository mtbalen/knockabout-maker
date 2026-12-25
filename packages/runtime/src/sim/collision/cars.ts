// Cars push each other apart: spec 09 section 5.
import type { InputFrame, ReadCopy, WorldFor } from '../core/index.ts'
import { BUDGETS, moveTo, setProperty, spend, traitOf } from '../core/index.ts'
import { buildGrid, eachPair } from './grid.ts'
import { type Form, formOf, isFlat, type Realm, realmOf, touches } from './shapes.ts'
import { sweep } from './sweep.ts'

interface Bumper {
  copy: ReadCopy
  form: Form
  realm: Realm
  weight: number
  radius: number
}

/**
 * Phase 3, when everything has moved. Pushes overlapping Cars apart, one pass, each pair once by lower serial and then
 * higher. Lists each pair in world.parted, and findContacts counts those as touching.
 */
export function partCars(world: WorldFor<'collision'>, _input: InputFrame): void {
  world.parted = []
  const cars: Bumper[] = []
  for (const copy of world.copies) {
    const car = copy.removed ? null : traitOf(copy, 'car')
    if (!car?.on || car.settings.bumpsCars !== true) continue
    const form = formOf(world, copy)
    if (!form) continue
    const radius = Math.min(form.x1 - form.x0, form.y1 - form.y0) / 2
    cars.push({ copy, form, realm: realmOf(world, copy), weight: Number(car.settings.weight), radius })
  }
  if (cars.length < 2) return
  const axes = isFlat(world) ? 2 : 3
  const boxes = new Float64Array(cars.length * 4)
  cars.forEach(({ copy: { x, y }, form }, i) => {
    boxes.set([x + form.x0, y + form.y0, x + form.x1, y + form.y1], i * 4)
  })
  const pairs: number[] = []
  const left = BUDGETS.pairsTested - world.budget.spent.pairsTested
  const tested = eachPair(
    buildGrid(boxes),
    (a, b) => cars[a]!.realm === cars[b]!.realm,
    left,
    (a, b) => pairs.push(a * cars.length + b),
  )
  if (tested > 0) spend(world, 'pairsTested', tested)
  for (const pair of pairs.sort((a, b) => a - b)) {
    part(world, cars[Math.floor(pair / cars.length)]!, cars[pair % cars.length]!, axes)
  }
}

function part(world: WorldFor<'collision'>, a: Bumper, b: Bumper, axes: 2 | 3): void {
  const at = ({ copy, form }: Bumper) => ({ form, x: copy.x, y: copy.y, height: copy.height })
  // An earlier pair may have parted these two already.
  if (!touches(at(a), at(b), axes)) return
  const centre = ({ copy, form }: Bumper) => [
    copy.x + (form.x0 + form.x1) / 2,
    copy.y + (form.y0 + form.y1) / 2,
  ]
  const [ax, ay] = centre(a) as [number, number]
  const [bx, by] = centre(b) as [number, number]
  const distance = Math.sqrt((bx - ax) * (bx - ax) + (by - ay) * (by - ay))
  const over = a.radius + b.radius - distance
  // Two long boxes can overlap at their ends while the circles do not.
  if (over <= 0) return
  const [nx, ny] = distance === 0 ? [1, 0] : [(bx - ax) / distance, (by - ay) / distance]
  const both = a.weight + b.weight
  push(world, a.copy, (-nx * over * b.weight) / both, (-ny * over * b.weight) / both)
  push(world, b.copy, (nx * over * a.weight) / both, (ny * over * a.weight) / both)
  const closing = (b.copy.vx - a.copy.vx) * nx + (b.copy.vy - a.copy.vy) * ny
  if (closing < 0) {
    const k = (-1.25 * closing) / both
    shove(world, a.copy, -nx * k * b.weight, -ny * k * b.weight)
    shove(world, b.copy, nx * k * a.weight, ny * k * a.weight)
  }
  world.parted.push({ a: a.copy.serial, b: b.copy.serial })
}
/** Walls still stop it. */
function push(world: WorldFor<'collision'>, copy: ReadCopy, dx: number, dy: number): void {
  const { x, y } = sweep(world, copy, { dx, dy, dh: 0 }, { mode: 'axes' })
  moveTo(world, copy, x, y)
}
function shove(world: WorldFor<'collision'>, copy: ReadCopy, vx: number, vy: number): void {
  setProperty(world, copy, 'speedX', copy.vx + vx)
  setProperty(world, copy, 'speedY', copy.vy + vy)
}
