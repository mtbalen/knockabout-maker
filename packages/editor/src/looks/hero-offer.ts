// "Use Knight instead of Crab": offered when somebody has drawn or fetched a figure while the starter's own still walks with
// the arrow keys. Otherwise the wrong one moves in Play.
import type { ProjectDoc, Thing, ThingId } from '@knockabout/model'
import type { OpenBench } from '../shell/ui/index.ts'
import { useInstead as instead, isSteered, starterToReplace } from './stand-in.ts'

/** Somebody who can walk, not a tree. */
const isFigure = (thing: Thing) => isSteered(thing) || thing.looks.some(({ name }) => name === 'Walk')
/** The last offer that waits for its figure to be placed. There is never more than one. */
let waiting = () => {}

/** False if there is nothing to offer: then something else may be said. */
export function offerHero(
  { bench, tell, announce }: Pick<OpenBench, 'bench' | 'tell' | 'announce'>,
  id: ThingId,
) {
  const { project, view } = bench
  waiting()
  const find = (now: ProjectDoc) => {
    const thing = now.things.find((each) => each.id === id)
    const scene = now.scenes.find((each) => each.id === view.get().scene)
    const starter = thing && starterToReplace(now, scene, thing)
    return starter ? { thing, starter } : null
  }
  const placed = (now: ProjectDoc) =>
    now.scenes.some(({ copies }) => copies.some(({ thing }) => thing === id))
  const use = ({ thing, starter }: { thing: Thing; starter: Thing }) => {
    waiting()
    project.run(instead, { picture: thing.id, of: starter.id })
    // Not the Thing: that would be in hand, and the next click would make a second one.
    const { scene } = view.get()
    const { scenes } = project.get().project
    const copy = scenes.find((each) => each.id === scene)?.copies.find((each) => each.thing === starter.id)
    view.set({ selection: copy ? { kind: 'copies', scene, ids: [copy.id] } : { kind: 'nothing' } })
    announce(`${starter.name} is now ${thing.name}, and does what it did.`)
  }
  const say = () => {
    const found = find(project.get().project)
    if (!found) return false
    const { thing, starter } = found
    const words = !isFigure(thing)
      ? `${thing.name} is ready. Click the Stage to place it.`
      : isSteered(thing)
        ? `${starter.name} walks with the arrow keys as well.`
        : `${starter.name} walks with the arrow keys, and ${thing.name} does not.`
    tell(words, {
      actions: [{ words: `Use ${thing.name} instead of ${starter.name}`, run: () => use(found) }],
    })
    return true
  }
  if (!say()) return false
  const { project: now } = project.get()
  // A drawing may be a tree: once is enough.
  if (placed(now) || !now.things.some((each) => each.id === id && isFigure(each))) return true
  // A message goes away at the next change, and that is mostly the click that places it. So it is said once more then.
  const stop = project.onCommit(({ project: now }) => {
    if (!now.things.some((each) => each.id === id)) return waiting()
    if (!placed(now)) return
    waiting()
    // After the bench has cleared the old message.
    queueMicrotask(say)
  })
  waiting = () => {
    stop()
    waiting = () => {}
  }
  return true
}
