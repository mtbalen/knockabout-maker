// "Start your own game", when the lesson is done: whom the player steers, on the same ground, and nothing else. So the
// rule of the lesson is not in the way.
import type { ProjectDoc, ThingId } from '@knockabout/model'
import { dropUnused } from '../looks/commands.ts'
import { walkerOf } from '../looks/walk-section.ts'

export function ownGame(
  project: ProjectDoc,
  hero: ThingId,
  { id, title }: { id: string; title: string },
): ProjectDoc | null {
  const found = project.things.find((thing) => thing.id === hero)
  const scene = project.scenes.find(({ copies }) => copies.some(({ thing }) => thing === hero))
  const copy = scene?.copies.find(({ thing }) => thing === hero)
  if (!found || !scene || !copy) return null
  const { groupValues: _, ...thing } = found
  const { music: __, fadeFor, ...ground } = scene
  /** Its walk belongs to its looks. */
  const walk = ({ items }: ProjectDoc['sharedRules']) => ({
    items: items.filter((row) => walkerOf(row) === hero),
  })
  const own: ProjectDoc = {
    ...project,
    ...{ id, title, firstScene: scene.id, things: [thing], groups: [], values: [], paths: [] },
    sharedRules: { ...project.sharedRules, ...walk(project.sharedRules) },
    scenes: [
      {
        ...ground,
        ...{ copies: [copy], values: [], rules: { ...scene.rules, ...walk(scene.rules) } },
        ...(fadeFor ? { fadeFor: fadeFor.filter((who) => who === 'player' || who === hero) } : {}),
      },
    ],
  }
  return dropUnused(
    own,
    own.assets.map((asset) => asset.id),
  )
}
