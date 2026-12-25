// What the Stage says aloud: spec 04 sections 4.8 and 10.
import type { CopyPlacement, ProjectDoc, Scene } from '@knockabout/model'

/** "Crab 3": its place among the Crabs of the scene, in creation order. Alone, it is "Crab". */
export function copyNames(project: ProjectDoc, scene: Scene): Map<string, string> {
  const names = new Map(project.things.map(({ id, name }) => [id, name]))
  const all = new Map<string, number>()
  for (const { thing } of scene.copies) all.set(thing, (all.get(thing) ?? 0) + 1)
  const seen = new Map<string, number>()
  return new Map(
    scene.copies.map(({ id, thing }) => {
      const n = (seen.get(thing) ?? 0) + 1
      seen.set(thing, n)
      const name = names.get(thing) ?? 'Missing'
      return [id, all.get(thing) === 1 ? name : `${name} ${n}`]
    }),
  )
}
export function placeWords(scene: Scene, copy: Pick<CopyPlacement, 'x' | 'y' | 'height'>): string {
  const at = `X ${shortNumber(copy.x)}, Y ${shortNumber(copy.y)}`
  return scene.view.kind === 'isometric' ? `${at}, height ${shortNumber(copy.height ?? 0)}` : at
}
export const shortNumber = (n: number) => String(Math.round(n * 100) / 100)
const COMPASS = { right: 'east', down: 'south', left: 'west', up: 'north' } as const
export type Way = keyof typeof COMPASS
/** Places have compass words in an isometric scene, and never "up". */
export const wayWords = (scene: Scene, way: Way) => (scene.view.kind === 'isometric' ? COMPASS[way] : way)

/** Reading order: rows from the top, then from the left. */
export function readingOrder(copies: readonly CopyPlacement[]): CopyPlacement[] {
  return copies
    .map((copy, i) => ({ copy, i }))
    .sort((a, b) => a.copy.y - b.copy.y || a.copy.x - b.copy.x || a.i - b.i)
    .map(({ copy }) => copy)
}
