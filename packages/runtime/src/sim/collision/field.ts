// What can stop a mover: Solid Copies, One-way Ledges and tiles, ready to look up.
//
// A field is worked out from the world, so it is kept only from fitShapes to findContacts of one step. Between those
// two, only sim/traits and partCars move anything. A sweep at any other time makes a field of its own.
import { type LayerId, type ThingId, thingsIn } from '@knockabout/model'
import type { Game, Obstacle, ReadCopy, ReadWorld } from '../core/index.ts'
import { layerOf, spaceOf, spend } from '../core/index.ts'
import { buildGrid, type Grid, queryGrid } from './grid.ts'
import { boxAt, type Form, formOf, isFlat, overlap, type Realm, realmOf, type Solidity } from './shapes.ts'
import { firstCell, lastCell, type TileLayer, tilesOf } from './tiles.ts'

export interface Blocker {
  copy: ReadCopy
  what: Obstacle
  form: Form
  realm: Realm
  ledge: boolean
  /** The Things it stops. Null for all. */
  affects: ReadonlySet<ThingId> | null
  /** Where it was when the grid was made. */
  x: number
  y: number
  /** It may move during this step, so it is looked at where it is now and not through the grid. */
  roams: boolean
}
export interface Field {
  step: number
  flat: boolean
  axes: 2 | 3
  tiles: readonly TileLayer[]
  blockers: Map<number, Blocker>
  still: Blocker[]
  grid: Grid
  roaming: Blocker[]
  /** x0 and x1 of the shape of each roaming one. */
  spans: number[]
}
/** Who is asking. Its box is given separately. */
export interface Mover {
  serial: number
  thing: ThingId
  realm: Realm
}
/** Something in the way, where it is now. */
export interface Found {
  what: Obstacle
  box: Solidity
  ledge: boolean
  /** Null for a tile. */
  copy: ReadCopy | null
}

const MEMBERS = new WeakMap<Game, Map<string, ReadonlySet<ThingId>>>()
function membersOf(game: Game, ref: string): ReadonlySet<ThingId> {
  let known = MEMBERS.get(game)
  if (!known) {
    known = new Map()
    MEMBERS.set(game, known)
  }
  let set = known.get(ref)
  if (!set) {
    set = new Set(thingsIn(game.index, ref).map((thing) => thing.id))
    known.set(ref, set)
  }
  return set
}

const FIELDS = new WeakMap<object, Field>()
/** The one of this step, or a new one that nobody keeps. */
export function fieldOf(world: ReadWorld): Field {
  const kept = FIELDS.get(world)
  return kept?.step === world.step ? kept : makeField(world)
}
export const keepField = (world: ReadWorld): void => {
  FIELDS.set(world, makeField(world))
}
export const dropField = (world: ReadWorld): void => {
  FIELDS.delete(world)
}

function makeField(world: ReadWorld): Field {
  const flat = isFlat(world)
  const blockers = new Map<number, Blocker>()
  const still: Blocker[] = []
  const roaming: Blocker[] = []
  for (const copy of world.copies) {
    if (copy.removed) continue
    const blocker = blockerOf(world, copy, flat)
    if (!blocker) continue
    blockers.set(copy.serial, blocker)
    if (blocker.roams) roaming.push(blocker)
    else still.push(blocker)
  }
  const boxes = new Float64Array(still.length * 4)
  still.forEach(({ x, y, form }, i) => {
    boxes.set([x + form.x0, y + form.y0, x + form.x1, y + form.y1], i * 4)
  })
  const grid = buildGrid(boxes)
  const spans = roaming.flatMap(({ form }) => [form.x0, form.x1])
  const axes = flat ? 2 : 3
  return { step: world.step, flat, axes, tiles: tilesOf(world), blockers, still, grid, roaming, spans }
}
function blockerOf(world: ReadWorld, copy: ReadCopy, flat: boolean): Blocker | null {
  let solid: ReadCopy['traits'][number] | null = null
  let ledge = false
  let roams = copy.heightMove !== null || copy.falling || copy.support !== null
  for (const trait of copy.traits) {
    if (trait.type === 'draggable') roams = true
    if (!trait.on) continue
    if (trait.type === 'solid') solid = trait
    else if (trait.type === 'oneWayLedge') ledge = flat
    else if (trait.type === 'topDownMover' || trait.type === 'pathFollower') roams = true
  }
  if (!solid && !ledge) return null
  const layer = layerOf(world, copy)
  // A layer with parallax is drawn elsewhere than it stands. Nothing on it stops anything.
  if (!layer || spaceOf(layer) === 'backdrop') return null
  const form = formOf(world, copy)
  if (!form) return null
  const wanted = solid?.settings.affects ?? 'everything'
  return {
    copy,
    what: { kind: 'copy', serial: copy.serial },
    form,
    realm: realmOf(world, copy, flat),
    // Both at once is refused by checkTraits. If it happens all the same, Solid is the stronger.
    ledge: !solid,
    affects: wanted === 'everything' ? null : membersOf(world.game, String(wanted)),
    x: copy.x,
    y: copy.y,
    // Other movers with Solid are refused, but if one gets here it must not be missed.
    roams: roams || copy.vx !== 0 || copy.vy !== 0 || copy.movedBy !== null,
  }
}

/** This one is about to move, so stop trusting the grid about it. */
export function setRoaming(field: Field, serial: number): void {
  const blocker = field.blockers.get(serial)
  if (!blocker || blocker.roams) return
  blocker.roams = true
  field.roaming.push(blocker)
  field.spans.push(blocker.form.x0, blocker.form.x1)
}
/** It has a new hit shape. */
export function reshape(world: ReadWorld, copy: ReadCopy, form: Form | null): void {
  const field = fieldOf(world)
  const blocker = field.blockers.get(copy.serial)
  if (blocker && form) {
    blocker.form = form
    setRoaming(field, copy.serial)
    const at = field.roaming.indexOf(blocker) * 2
    field.spans[at] = form.x0
    field.spans[at + 1] = form.x1
  } else if (blocker || form) keepField(world)
}
const liveBox = ({ copy, form }: Blocker): Solidity => boxAt(form, copy.x, copy.y, copy.height)

/**
 * Copies that could stop this mover and whose boxes overlap the given one. In a flat scene the height is not compared.
 * Null if the budget is spent: it counts the Copies whose boxes do meet.
 */
export function copiesNear(
  world: ReadWorld,
  field: Field,
  mover: Mover,
  { lo, hi }: Solidity,
  want: { ledges: boolean; ignore: (what: Obstacle) => boolean },
): Found[] | null {
  const out: Found[] = []
  let tested = 0
  const [x0, y0, x1, y1] = [lo[0], lo[1], hi[0], hi[1]]
  const offer = (blocker: Blocker) => {
    const { copy, form, what, ledge } = blocker
    if (copy.y + form.y0 >= y1 || copy.y + form.y1 <= y0) return
    if (!field.flat && (copy.height >= hi[2] || copy.height + form.tall <= lo[2])) return
    tested++
    if (copy.serial === mover.serial || blocker.realm !== mover.realm) return
    if (ledge ? !want.ledges : blocker.affects && !blocker.affects.has(mover.thing)) return
    if (!want.ignore(what)) out.push({ what, box: liveBox(blocker), ledge, copy })
  }
  if (field.still.length > 0) {
    queryGrid(field.grid, x0, y0, x1, y1, (i) => {
      const blocker = field.still[i]!
      const { copy, form } = blocker
      // Moved without a sweep, after the grid was made: it joins the others below.
      if (copy.x !== blocker.x || copy.y !== blocker.y) setRoaming(field, copy.serial)
      if (!blocker.roams && copy.x + form.x0 < x1 && copy.x + form.x1 > x0) offer(blocker)
    })
  }
  // Every mover looks at every roaming Solid, so this loop is kept as short as can be.
  const { roaming, spans } = field
  for (let i = 0; i < roaming.length; i++) {
    const x = roaming[i]!.copy.x
    if (x + spans[i * 2]! < x1 && x + spans[i * 2 + 1]! > x0) offer(roaming[i]!)
  }
  return tested === 0 || spend(world, 'pairsTested', tested) ? out : null
}

export const tileAt = (id: LayerId, column: number, row: number, at: number): Obstacle => ({
  kind: 'tile',
  layer: id,
  column,
  row,
  at,
})
/** Full tiles and blocks that a box overlaps. */
export function tilesInside(field: Pick<Field, 'tiles' | 'axes'>, realm: Realm, box: Solidity): Found[] {
  const out: Found[] = []
  for (const layer of field.tiles) {
    if (layer.realm !== realm) continue
    const [w, h] = layer.size
    const lastRow = lastCell(box.hi[1], h, layer.rows)
    const lastColumn = lastCell(box.hi[0], w, layer.columns)
    for (let row = firstCell(box.lo[1], h); row <= lastRow; row++) {
      for (let column = firstCell(box.lo[0], w); column <= lastColumn; column++) {
        const cell = row * layer.columns + column
        for (let i = layer.start[cell]!; i < layer.start[cell + 1]!; i++) {
          if (layer.ledge[i] === 1) continue
          const tile = tileBox(layer, column, row, i)
          if (!overlap(box, tile, field.axes)) continue
          out.push({ what: tileAt(layer.id, column, row, layer.at[i]!), box: tile, ledge: false, copy: null })
        }
      }
    }
  }
  return out
}
export function tileBox({ size: [w, h], bottom, top }: TileLayer, column: number, row: number, i: number) {
  const box: Solidity = {
    lo: [column * w, row * h, bottom[i]!],
    hi: [(column + 1) * w, (row + 1) * h, top[i]!],
  }
  return box
}
export const keyOf = (what: Obstacle): string =>
  what.kind === 'copy'
    ? `c${what.serial}`
    : what.kind === 'tile'
      ? `${what.layer} ${what.column} ${what.row} ${what.at}`
      : `e${what.side}`
