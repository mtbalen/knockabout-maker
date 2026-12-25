// A plain player for tests: it sees what inspect() tells, and answers with keys and clicks, as a person would.
// It walks round what blocks, shoots what it can see, hops to reach the Magpie, and fetches its bolts.
import type { ProjectDoc } from '@knockabout/model'
import type { CopyInfo, Snapshot } from '@knockabout/runtime'
import { FIGHT_ZOOM } from './rooms.ts'

export type Way = 'left' | 'right' | 'up' | 'down'
export interface Wish {
  ways: Way[]
  hop: boolean
  /** Where to click, in pixels of the view. */
  click: { x: number; y: number } | null
}
const SQUARE = 32
interface Spot {
  x: number
  y: number
}

/** The squares that cannot be entered, by column and row, and those a shot from the floor cannot cross. */
export function blockedSquares(project: ProjectDoc, id = 's_yard') {
  const scene = project.scenes.find((each) => each.id === id)!
  const [columns, rows] = [scene.width / SQUARE, scene.height / SQUARE]
  const blocked = new Set<number>()
  for (const { tiles } of scene.layers)
    for (const [column, row] of tiles?.blocks ?? []) blocked.add(row * columns + column)
  for (const { thing, x, y } of scene.copies)
    if (thing === 't_pallet') blocked.add(Math.floor(y / SQUARE) * columns + Math.floor(x / SQUARE))
  return { columns, rows, blocked }
}
type Room = ReturnType<typeof blockedSquares>
const squareAt = ({ columns }: Room, { x, y }: Spot) =>
  Math.floor(y / SQUARE) * columns + Math.floor(x / SQUARE)
const middle = ({ columns }: Room, square: number): Spot => ({
  x: ((square % columns) + 0.5) * SQUARE,
  y: (Math.floor(square / columns) + 0.5) * SQUARE,
})
/** The next square on the shortest way, or null. Corners are not cut. */
function nextSquare(room: Room, from: number, to: number): number | null {
  if (from === to) return to
  const cameFrom = new Map<number, number>([[to, to]])
  const queue = [to]
  const free = (at: number) => at === from || !room.blocked.has(at)
  for (const at of queue) {
    const [right, down] = [1, room.columns]
    const straight = [right, -right, down, -down]
    const slanted = [right + down, right - down, -right + down, -right - down]
    for (const by of [...straight, ...slanted]) {
      if (cameFrom.has(at + by) || !free(at + by)) continue
      if (slanted.includes(by)) {
        const across = by > 0 === (by === right + down) ? Math.sign(by) : -Math.sign(by)
        if (!free(at + across) || !free(at + by - across)) continue
      }
      cameFrom.set(at + by, at)
      if (at + by === from) return at
      queue.push(at + by)
    }
  }
  return null
}
function isClear(room: Room, a: Spot, b: Spot): boolean {
  const far = Math.hypot(b.x - a.x, b.y - a.y)
  const steps = Math.ceil(far / 4)
  const [across, down] = [(b.x - a.x) / far, (b.y - a.y) / far]
  for (let i = 1; i < steps; i++) {
    // A bolt is 4 round and starts 5 to the right.
    for (const side of [-4, 9]) {
      const [x, y] = [
        a.x + ((b.x - a.x) * i) / steps - down * side,
        a.y + ((b.y - a.y) * i) / steps + across * side,
      ]
      if (room.blocked.has(squareAt(room, { x, y }))) return false
    }
  }
  return true
}
/** Keys that lead along the ground from a to b: up the screen is north-west. */
export function waysTo(a: Spot, b: Spot): Way[] {
  const [x, y] = [b.x - a.x, b.y - a.y]
  const far = Math.hypot(x, y)
  if (far < 4) return []
  const [across, down] = [(x - y) / far / Math.SQRT2, (x + y) / far / Math.SQRT2]
  const ways: Way[] = []
  if (Math.abs(across) > 0.38) ways.push(across > 0 ? 'right' : 'left')
  if (Math.abs(down) > 0.38) ways.push(down > 0 ? 'down' : 'up')
  return ways
}
/** In pixels of the view. inspect() does not tell the zoom, but only the Press Room has one. */
export const inView = (
  { camera, scene }: Snapshot,
  { x, y, height }: Pick<CopyInfo, 'x' | 'y' | 'height'>,
  up: number,
) => {
  const zoom = scene === 's_press' ? FIGHT_ZOOM / 100 : 1
  return {
    x: 240 + (x - y - (camera.x - camera.y)) * zoom,
    y: 135 + ((x + y) / 2 - (camera.x + camera.y) / 2 - height - up) * zoom,
  }
}

/** What it remembers is kept between calls. `wait` is the least time between two shots, in seconds. */
export function newPlayer(project: ProjectDoc, wait = 0.4) {
  let [room, scene] = [blockedSquares(project), 's_yard']
  let ready = 0
  /** Where it was when something last changed: its square, or how many machines are left. */
  let still = { key: '', since: 0 }
  let tries = 0
  return (now: Snapshot): Wish => {
    const wish: Wish = { ways: [], hop: false, click: null }
    if (
      now.scene !== scene &&
      project.scenes.some(({ id, view }) => id === now.scene && view.kind === 'isometric')
    ) {
      scene = now.scene
      room = blockedSquares(project, scene)
    }
    const all = (thing: string) => now.copies.filter((copy) => copy.thing === thing)
    const [tansy] = all('t_tansy')
    if (!tansy) return wish
    const time = now.sceneTime
    if (time < ready - 5) {
      ready = 0
      still = { key: '', since: 0 }
    }
    const away = (copy: Spot) => Math.hypot(copy.x - tansy.x, copy.y - tansy.y)
    const byDistance = <T extends Spot>(list: T[]) => list.sort((a, b) => away(a) - away(b))
    // Against a corner every shot may hit the crate beside it. So whoever is stuck rolls away for a moment.
    const key = `${squareAt(room, tansy)} ${now.copies.filter(({ thing }) => /sweeper|flinger|magpie/.test(thing)).length}`
    if (key !== still.key) still = { key, since: time }
    if (time - still.since > 3) {
      if (time - still.since > 3.6) {
        still.since = time
        tries++
      }
      return { ...wish, ways: [(['left', 'down', 'right', 'up'] as const)[tries % 4]!] }
    }
    const loose = byDistance(all('t_loose').filter((bolt) => !room.blocked.has(squareAt(room, bolt))))
    const [baler] = all('t_baler')
    // In the Press Room it looks round first, as the camera does. Its own zoom is right only then.
    if (baler && time < 3) return wish
    const machines = byDistance([...all('t_sweeper'), ...all('t_flinger'), ...all('t_magpie')])
    const bolts = Number(now.projectValues.v_bolts)

    for (const washer of all('t_washer')) if (away(washer) < 42 && tansy.height === 0) wish.hop = true
    const isShown = (each: CopyInfo) => {
      const { x, y } = inView(now, each, 8)
      return x > 5 && x < 475 && y > 45 && y < 265
    }
    const seen = machines.filter((each) => away(each) < 190 && isShown(each) && isClear(room, tansy, each))
    const isOpen = baler?.values.v_open === true && away(baler) < 300 && isClear(room, tansy, baler)
    const target = seen[0] && (away(seen[0]) < 90 || !isOpen) ? seen[0] : isOpen ? baler : seen[0]
    if (target && bolts > 0 && time >= ready) {
      const point = inView(now, target, 8)
      const isMagpie = target.thing === 't_magpie'
      if (isMagpie && tansy.height === 0) wish.hop = true
      if (isMagpie ? tansy.height > 12 : tansy.height < 6) {
        wish.click = point
        ready = time + wait
      }
    }
    // Out of the light, before the crate comes down in it: towards the middle, or else the way it was going.
    const [light] = byDistance([...all('t_hatch'), ...all('t_falling')])
    if (light && away(light) < 40) {
      const [x, y] = [tansy.x < 256 ? 60 : -60, tansy.y < 256 ? 60 : -60]
      return { ...wish, ways: waysTo(tansy, { x: tansy.x + x, y: tansy.y + y / 3 }) }
    }
    const goal = ((): Spot | null => {
      if (loose[0] && (bolts < 3 || !target || away(loose[0]) < 60)) return loose[0]
      if (baler) {
        if (target || Number(baler.values.v_baler_grit) <= 0) return null
        if (loose[0] && bolts < 6) return loose[0]
        const front = { x: Math.min(400, Math.max(112, baler.x)), y: 240 }
        return away(front) > 60 ? front : null
      }
      if (machines.length === 0) return all('t_exit')[0] ?? null
      if (target) return null // Stand and shoot.
      return machines[0] ?? null
    })()
    if (!goal) return wish
    const [from, to] = [squareAt(room, tansy), squareAt(room, goal)]
    const next = nextSquare(room, from, to)
    const isLast = next === null || next === to
    // Out of a square by its middle, so that corners do not catch.
    let step = isLast ? goal : middle(room, next)
    // Tansy is 20 wide, so a crate beside the way catches whoever is more than 6 to one side. First to the middle.
    if (next !== null && next !== from) {
      const here = middle(room, from)
      const isAcross = Math.floor(next / room.columns) === Math.floor(from / room.columns)
      const isDown = next % room.columns === from % room.columns
      if (isAcross && Math.abs(tansy.y - here.y) > 6) step = { x: tansy.x, y: here.y }
      if (isDown && Math.abs(tansy.x - here.x) > 6) step = { x: here.x, y: tansy.y }
    }
    wish.ways = waysTo(tansy, step)
    return wish
  }
}
