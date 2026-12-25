import { ACTION_BY_ID } from '../catalogue/index.ts'
import type { SceneId, ThingId } from '../document.ts'
import { type ProjectIndex, thingsIn } from '../project-index.ts'
import { allRules } from './walk.ts'

/** The Things that some rule creates, itself or through a Group. A cache: an index never changes. */
const created = new WeakMap<ProjectIndex, ReadonlySet<ThingId>>()
function createdThings(index: ProjectIndex): ReadonlySet<ThingId> {
  const known = created.get(index)
  if (known) return known
  const out = new Set<ThingId>()
  const seen = new Set<string>()
  for (const { rule } of allRules(index.project)) {
    if (rule.off) continue
    for (const { act, off, with: params } of rule.do) {
      const makes = off || act === null ? undefined : ACTION_BY_ID.get(act)?.makes
      const made = makes === undefined ? undefined : params[makes]
      if (typeof made !== 'string' || seen.has(made)) continue
      seen.add(made)
      for (const thing of thingsIn(index, made)) out.add(thing.id)
    }
  }
  created.set(index, out)
  return out
}

/**
 * Can there be just one Copy of this Thing where a rule runs? Then the editor writes "Crumb", not "those Crumbs":
 * spec 04 section 4.6. True if no scene of that Rulebook has two placed, and no rule creates one.
 */
export function onlyOne(index: ProjectIndex, thing: ThingId, book: SceneId | 'shared'): boolean {
  if (!index.things.has(thing) || createdThings(index).has(thing)) return false
  const scenes = index.project.scenes.filter((scene) =>
    book === 'shared' ? scene.useSharedRules : scene.id === book,
  )
  return scenes.every((scene) => scene.copies.filter((copy) => copy.thing === thing).length <= 1)
}
