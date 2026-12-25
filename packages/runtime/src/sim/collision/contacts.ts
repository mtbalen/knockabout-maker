// Who touches whom: spec 03 sections 5, "Overlap events", and 7, "Collision".
import type { Contact, InputFrame, ObstacleSide, ReadCopy, WorldFor } from '../core/index.ts'
import { BUDGETS, spend } from '../core/index.ts'
import { dropField } from './field.ts'
import { buildGrid, eachPair } from './grid.ts'
import { type Mover, meetingTime } from './meeting.ts'
import { type PairTable, pairsOf } from './pairs.ts'
import { boxAt, formOf, isFlat, oppositeSide, overlap, type Realm, realmOf } from './shapes.ts'

type World = WorldFor<'collision'>

/** Phase 4. Builds world.contacts from positions, world.hits, world.parted and the contacts of the step before. */
export function findContacts(world: World, _input: InputFrame): void {
  // The rules may move anything.
  dropField(world)
  const table = pairsOf(world)
  const touching = table ? contactsNow(world, table) : []
  const last = world.contacts.touching
  const alive = new Set<number>()
  if (last.length > 0) for (const copy of world.copies) if (!copy.removed) alive.add(copy.serial)
  world.contacts = {
    began: without(touching, last),
    touching,
    // Removing a Copy ends its contacts without a word.
    ended: without(last, touching).filter(({ a, b }) => alive.has(a) && alive.has(b)),
  }
}
/** Those of the first list whose pair is not in the second. Both are sorted by a, then b. */
function without(some: readonly Contact[], others: readonly Contact[]): Contact[] {
  let at = 0
  return some.filter(({ a, b }) => {
    while (at < others.length && (others[at]!.a < a || (others[at]!.a === a && others[at]!.b < b))) at++
    return others[at]?.a !== a || others[at]?.b !== b
  })
}

interface Body extends Mover {
  copy: ReadCopy
  realm: Realm
  /** Its Thing's number in the table. */
  number: number
}
const SIDES: readonly (ObstacleSide | null)[] = [0, 90, 180, 270, 'higher', 'lower', null]

function contactsNow(world: World, table: PairTable): Contact[] {
  const flat = isFlat(world)
  const axes = flat ? 2 : 3
  const bodies: Body[] = []
  for (const copy of world.copies) {
    const number = copy.removed ? undefined : table.numbers.get(copy.thing)
    const form = number === undefined ? null : formOf(world, copy)
    if (number === undefined || !form) continue
    const { x, y, height } = copy
    // One that wrapped or was thrown did not pass through what lies between.
    const from = copy.snap ? { x, y, height } : copy.before
    bodies.push({ copy, form, realm: realmOf(world, copy, flat), number, x, y, height, from })
  }
  const matters = (a: number, b: number) => {
    const [one, other] = [bodies[a]!, bodies[b]!]
    return one.realm === other.realm && table.matters[one.number * table.size + other.number] === 1
  }

  /** By place in `bodies`: a * length + b, which sorts by serial. */
  const found = new Map<number, Contact>()
  let full = false
  const add = (a: number, b: number, time: number, side: ObstacleSide | null) => {
    const key = a * bodies.length + b
    const known = found.get(key)
    if (known) {
      if (known.side === null || (side !== null && time < known.time)) known.side = side
      else if (side !== null && time === known.time && SIDES.indexOf(side) < SIDES.indexOf(known.side)) {
        known.side = side
      }
      known.time = Math.min(known.time, time)
    } else if (found.size < BUDGETS.pairsReported) {
      found.set(key, { a: bodies[a]!.copy.serial, b: bodies[b]!.copy.serial, time, side })
    } else full = true
  }

  const boxes = new Float64Array(bodies.length * 4)
  bodies.forEach(({ form, x, y, from }, i) => {
    boxes[i * 4] = Math.min(x, from.x) + form.x0
    boxes[i * 4 + 1] = Math.min(y, from.y) + form.y0
    boxes[i * 4 + 2] = Math.max(x, from.x) + form.x1
    boxes[i * 4 + 3] = Math.max(y, from.y) + form.y1
  })
  const left = BUDGETS.pairsTested - world.budget.spent.pairsTested
  const tested = eachPair(buildGrid(boxes), matters, left, (a, b) => {
    const time = meetingTime(bodies[a]!, bodies[b]!, axes)
    if (time !== null) add(a, b, time, null)
  })
  if (tested > 0) spend(world, 'pairsTested', tested)

  const places = new Map(bodies.map(({ copy }, i) => [copy.serial, i]))
  /** A contact that movement kept from becoming an overlap. `side` is the side of the first that the second is on. */
  const addPair = (one: number, other: number, time: number, side: ObstacleSide | null) => {
    const [a, b] = [places.get(one), places.get(other)]
    if (a === undefined || b === undefined || !matters(a, b)) return
    if (a < b) add(a, b, time, side)
    else add(b, a, time, side === null ? null : oppositeSide(side))
  }
  for (const { copy, what, side, time } of world.hits) {
    if (what.kind === 'copy') addPair(copy, what.serial, time, side)
  }
  for (const body of flat ? [] : bodies) {
    const { support, serial } = body.copy
    const under = support?.kind === 'copy' ? bodies[places.get(support.serial) ?? -1] : undefined
    if (under && restsOn(body, under)) addPair(serial, under.copy.serial, 0, 'lower')
  }
  for (const { a, b } of world.parted) {
    const [one, other] = [bodies[places.get(a) ?? -1], bodies[places.get(b) ?? -1]]
    if (one && other) addPair(a, b, meetingTime(one, other, axes) ?? 1, null)
  }

  if (found.size > 0 && !spend(world, 'pairsReported', found.size)) return []
  if (full) spend(world, 'pairsReported', BUDGETS.pairsReported)
  return [...found.keys()].sort((a, b) => a - b).map((key) => found.get(key)!)
}
/** Landing counts as touching, so standing there afterwards does too. */
const restsOn = (body: Body, under: Body): boolean =>
  body.height === under.height + under.form.tall &&
  overlap(boxAt(body.form, body.x, body.y, 0), boxAt(under.form, under.x, under.y, 0), 2)
