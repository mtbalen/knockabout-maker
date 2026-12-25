// A Thing takes a moment to make: its picture is drawn or read, and stored. What the maker does meanwhile counts at once:
//   a click on the Stage is a placement already made, and Esc after it does not take it back;
//   whoever has gone on to something else is not called back: the Thing is only added, and placed where it was clicked.
import { createLocal } from '../shell/ui/local.ts'

/** What a finished job hands on: the id of the Thing. Tiles have none. */
type Made = string | null
type Place = (thing: string) => void
export interface Job {
  /** Is the maker still waiting for it? Then it comes into hand, and otherwise not. */
  attends(): boolean
}
interface Running extends Job {
  readonly words: string
  readonly tiles: boolean
  leave(): void
  places: Place[]
  acts: (() => void)[]
}
export const making = createLocal<{ words: string | null; tiles: boolean }>({ words: null, tiles: false })
let running: Running[] = []
/** The Thing of the job that ended last, for a press that began before that. */
let last: Made = null

const show = () => {
  const now = running.at(-1)
  making.set({ words: now?.words ?? null, tiles: now?.tiles ?? false })
}
/** `work` gives the Thing it made, or null if there is none, and then it has said why. */
export async function whileMaking(words: string, work: (job: Job) => Promise<Made>): Promise<void> {
  await run(words, false, work)
}
/** The same for tiles: `work` says whether there are any now. */
export async function whileMakingTiles(words: string, work: () => Promise<boolean>): Promise<void> {
  await run(words, true, async () => ((await work()) ? '' : null))
}
async function run(words: string, tiles: boolean, work: (job: Job) => Promise<Made>) {
  let attends = true
  const job: Running = {
    ...{ words, tiles, places: [], acts: [] },
    attends: () => attends,
    leave() {
      attends = false
      job.acts = []
    },
  }
  running.push(job)
  show()
  let made: Made = null
  try {
    made = await work(job)
  } finally {
    running = running.filter((each) => each !== job)
    if (!tiles) last = made
    show()
    if (made !== null) {
      for (const place of job.places) place(made)
      for (const act of job.acts) act()
    }
  }
}
/** A placement of the Thing that is being made. If it is there by now, at once. If it could not be made, never. */
export function placeWhenMade(place: Place): void {
  const job = running.findLast(({ tiles }) => !tiles)
  if (job) job.places.push(place)
  else if (last !== null) place(last)
}
/** Painting needs what is being made in hand: now, or once it is. */
export function whenInHand(act: () => void): void {
  const job = running.at(-1)
  if (job) job.acts.push(act)
  else act()
}
/** The maker has gone on to something else, or wants nothing in hand. What was clicked for the Thing stays. */
export function goOn(): void {
  for (const job of running) job.leave()
}
