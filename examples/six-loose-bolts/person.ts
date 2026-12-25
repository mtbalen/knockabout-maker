// People to try a room on, for tuning how hard it is. Unlike the plain player, they see late, wait between shots and
// miss a little. They hop over Washers and leave the light under a falling crate, but never get out of a Sweeper's way: a person who does will do better.
import type { ProjectDoc } from '@knockabout/model'
import { createRuntime, type InputFrame } from '@knockabout/runtime'
import { inView, newPlayer } from './player.ts'

/** Steps from seeing to clicking; seconds between shots; how far a click may miss, in pixels of the view. */
export const PEOPLE = {
  quick: { late: 12, wait: 0.6, miss: 8 },
  ordinary: { late: 18, wait: 1.1, miss: 16 },
  new: { late: 24, wait: 1.6, miss: 26 },
}
export type Person = keyof typeof PEOPLE
export interface Try {
  won: boolean
  seconds: number
  charge: number
  /** When it was hurt, in seconds, and by what. */
  hurt: [number, string][]
}

/** One go at a room, from full Charge, for two minutes at most. */
export async function tryRoom(
  project: ProjectDoc,
  sceneId: string,
  person: Person,
  seed: number,
  isGentle = false,
): Promise<Try> {
  const { late, wait, miss } = PEOPLE[person]
  const game = structuredClone(project)
  if (isGentle)
    for (const value of game.values)
      if (/^v_(most|charge)$/.test(value.id)) Object.assign(value, { start: 8 })
  const bit = (id: string) => 1 << game.controls.findIndex((each) => each.id === id)
  const hop = bit('i_hop')
  let random = seed * 7919
  const chance = () => {
    random = (random * 16807) % 2147483647
    return random / 2147483647
  }
  const off = () => (chance() + chance() - 1) * miss

  const runtime = createRuntime({ headless: true })
  await runtime.load(game, { get: async () => new Blob() })
  runtime.start({ seed, sceneId })
  runtime.step(1)
  const play = newPlayer(game, wait)
  const hurt: Try['hurt'] = []
  let [held, noHopBefore, step, charge] = [0, 0, 0, runtime.inspect().projectValues.v_charge as number]
  /** Clicks on their way. Without a place: at the Magpie, wherever it is by then. */
  let later: { at: number; click: { x: number; y: number } | null }[] = []
  for (; step < 7200; step++) {
    const due = later.find(({ at }) => at <= step)
    if (step % 6 > 0 && !due) {
      runtime.step(1, { held: held & ~hop })
      held &= ~hop
      continue
    }
    const now = runtime.inspect()
    if (now.scene !== sceneId) break
    const left = Number(now.projectValues.v_charge)
    const [tansy] = now.copies.filter(({ thing }) => thing === 't_tansy')
    if (left < charge && tansy) {
      const [by] = now.copies
        .filter(({ thing }) => /sweeper|washer|falling/.test(thing))
        .sort((a, b) => Math.hypot(a.x - tansy.x, a.y - tansy.y) - Math.hypot(b.x - tansy.x, b.y - tansy.y))
      hurt.push([Math.round(step / 60), by?.thing.slice(2) ?? '?'])
    }
    charge = left
    if (left <= 0) break
    let next = held & ~hop
    if (step > 60 && step % 6 === 0) {
      const wish = play(now)
      next = wish.ways.reduce((all, way) => all | bit(`i_${way}`), 0)
      if (wish.hop && step > noHopBefore) {
        noHopBefore = step + wait * 60
        next |= hop
        if (now.copies.some(({ thing }) => thing === 't_magpie'))
          later.push({ at: step + 10 + Math.round(chance() * late * 0.6), click: null })
      }
      if (wish.click) later.push({ at: step + late, click: wish.click })
    }
    const pointers: InputFrame['pointers'] = []
    if (due) {
      later = later.filter((each) => each !== due)
      const magpie = now.copies.find(({ thing }) => thing === 't_magpie')
      const at = due.click ?? (magpie && inView(now, magpie, 8))
      if (at)
        pointers.push({
          ...{ id: 1, state: 'down' },
          ...{ x: Math.round((at.x + off()) * 16), y: Math.round((at.y + off()) * 16) },
        })
    }
    runtime.step(1, { held: next, pressed: next & ~held, pointers })
    held = next
  }
  return { won: runtime.inspect().scene !== sceneId, seconds: Math.round(step / 60), charge, hurt }
}
