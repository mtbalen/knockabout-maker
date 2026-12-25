// Copies that a typed number has put where nobody sees them.
import type { ProjectDoc } from '@knockabout/model'
import { useBench } from '../shell/ui/index.ts'
import { changeCopies, sceneIn } from './commands.ts'
import { isGround, placed } from './geometry.ts'
import { copyNames } from './words.ts'

type Seen = 'seen' | 'hardly' | 'gone'
/**
 * How much of a Copy the player can see: its solid part, as a drawing has empty paper round it. On a layer that moves on
 * its own there is no saying.
 */
function seenOf(project: ProjectDoc, id: string, copy: string): Seen {
  const scene = sceneIn(project, id)
  const one = scene?.copies.find((each) => each.id === copy)
  if (!scene || !one) return 'seen'
  const thing = project.things.find((each) => each.id === one.thing)
  const { box, layer } = placed(project, scene, one, thing)
  if (!isGround(layer)) return 'seen'
  const { x0, y0, x1, y1 } = box
  if (x1 < 0 || y1 < 0 || x0 > scene.width || y0 > scene.height) return 'gone'
  // Along each side by itself, so that a box without any width is no trouble.
  const part = (from: number, to: number, end: number) =>
    to > from ? (Math.min(to, end) - Math.max(from, 0)) / (to - from) : 1
  return part(x0, x1, scene.width) * part(y0, y1, scene.height) < 0.5 ? 'hardly' : 'seen'
}
/** What to say if the last change sent some of these out of the scene. Null if it did not. */
export function wentOut(was: ProjectDoc, now: ProjectDoc, scene: string, ids: readonly string[]) {
  const rank: Record<Seen, number> = { seen: 0, hardly: 1, gone: 2 }
  const worse = ids
    .map((id) => ({ id, seen: seenOf(now, scene, id), before: seenOf(was, scene, id) }))
    .filter(({ seen, before }) => rank[seen] > rank[before])
  const gone = worse.filter(({ seen }) => seen === 'gone')
  const [first, ...more] = gone.length > 0 ? gone : worse
  if (!first) return null
  const [part, all] = gone.length > 0 ? ['', ''] : ['Most of ', ' mostly']
  if (more.length > 0)
    return `${more.length + 1} Copies are${all} outside the scene now, where nobody sees them.`
  const copy = sceneIn(now, scene)?.copies.find(({ id }) => id === first.id)
  const name = now.things.find(({ id }) => id === copy?.thing)?.name ?? 'It'
  return `${part}${name} is outside the scene now, where nobody sees it.`
}
/**
 * What to say of a new Copy that hides another one of the same Thing, or is hidden by it, as after a second click in the
 * same place. Null if it does not.
 */
export function onAnother(project: ProjectDoc, id: string, copy: string): string | null {
  const scene = sceneIn(project, id)
  const one = scene?.copies.find((each) => each.id === copy)
  if (!scene || !one) return null
  const { box } = placed(
    project,
    scene,
    one,
    project.things.find((each) => each.id === one.thing),
  )
  const near = Math.max(4, Math.min(box.x1 - box.x0, box.y1 - box.y0) / 4)
  const under = scene.copies.find(
    (each) =>
      each.id !== copy &&
      each.thing === one.thing &&
      each.layer === one.layer &&
      Math.hypot(each.x - one.x, each.y - one.y) <= near &&
      Math.abs((each.height ?? 0) - (one.height ?? 0)) <= near,
  )
  if (!under) return null
  const names = copyNames(project, scene)
  return `${names.get(copy)} lies right on ${names.get(under.id)}, so you see only one.`
}
/** `changeCopies` for typed numbers: it says when one has left the scene, with Undo at hand. */
export function useChangeCopies() {
  const { bench, tell } = useBench()
  return (args: Parameters<typeof changeCopies.run>[1]) => {
    const was = bench.project.get().project
    bench.project.run(changeCopies, args)
    const words = wentOut(was, bench.project.get().project, args.scene, args.ids)
    if (words) tell(words, { actions: [{ words: 'Undo', run: () => void bench.project.undo() }] })
  }
}
