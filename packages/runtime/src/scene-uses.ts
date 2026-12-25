import {
  type Condition,
  isAnyOf,
  type Look,
  lookFor,
  type ProjectIndex,
  type Rule,
  type Rulebook,
  type Scene,
  type SceneId,
  type ThingId,
  type ThingRef,
  thingsIn,
} from '@knockabout/model'
import { firstLook } from './sim/core/create.ts'

/** The rules that run in a scene, nested ones included, without those that are off. */
export function rulesOf({ project }: ProjectIndex, scene: Scene): Rule[] {
  const out: Rule[] = []
  const visit = (rule: Rule): void => {
    if (rule.off) return
    out.push(rule)
    rule.rules?.forEach(visit)
  }
  const read = (items: Rulebook['items']): void => {
    for (const item of items) {
      if (item.kind === 'rule') visit(item)
      else if (item.kind === 'section' && !item.off) read(item.items)
    }
  }
  if (scene.useSharedRules) read(project.sharedRules.items)
  read(scene.rules.items)
  return out
}
export const conditionsOf = (rule: Rule): Condition[] =>
  rule.when
    .flatMap((step) => (step.off ? [] : isAnyOf(step) ? step.any.flat() : [step]))
    .filter(({ off }) => !off)

/** Things placed in a scene, and those its rules can create there. */
export function thingsUsed(index: ProjectIndex, scene: Scene): Set<ThingId> {
  const things = new Set(scene.copies.map((copy) => copy.thing))
  for (const rule of rulesOf(index, scene)) {
    for (const { with: params, off } of rule.do) {
      if (off || typeof params.thing !== 'string') continue
      for (const thing of thingsIn(index, params.thing)) things.add(thing.id)
    }
  }
  return things
}

/**
 * The Looks that Copies can have in a scene: those they start with, and those its rules show. Nothing else gives a Copy
 * another Look. Only a live edit can leave one with a Look that is not among them.
 */
export function looksUsed(index: ProjectIndex, scene: Scene): Map<ThingId, Set<Look>> {
  const used = new Map([...thingsUsed(index, scene)].map((id): [ThingId, Set<Look>] => [id, new Set()]))
  const add = (id: ThingId, look: Look | undefined) => {
    if (look) used.get(id)?.add(look)
  }
  for (const [id] of used) {
    const thing = index.things.get(id)
    if (!thing) continue
    add(id, firstLook(thing, scene))
    // The one a live edit falls back on, and the face in a speech box.
    add(id, thing.looks[0])
  }
  for (const copy of scene.copies) {
    const thing = index.things.get(copy.thing)
    if (thing) add(thing.id, firstLook(thing, scene, copy.look))
  }
  for (const rule of rulesOf(index, scene)) {
    for (const { act, with: params, off } of rule.do) {
      if (off || act !== 'look.show' || typeof params.look !== 'string') continue
      const who = params.who as ThingRef | null | undefined
      const some = who && index.things.has(who.ref) ? [who.ref] : used.keys()
      for (const id of some) add(id, lookFor(index, id, params.look))
    }
  }
  return used
}

/**
 * The scenes that the rules of this one can go to, itself left out. Rules that all scenes share name every scene alike, so the order is
 * that of the document, beginning after this one: most stories are laid out as they are played. A new start comes last.
 */
export function scenesNext(index: ProjectIndex, scene: Scene): SceneId[] {
  const { scenes, firstScene } = index.project
  const here = scenes.findIndex(({ id }) => id === scene.id)
  const after = [...scenes.slice(here + 1), ...scenes.slice(0, here)].map(({ id }) => id)
  const found = new Set<SceneId>()
  let again = false
  for (const rule of rulesOf(index, scene)) {
    for (const { act, with: params, off } of rule.do) {
      if (off) continue
      if (act === 'scene.go' && typeof params.scene === 'string') found.add(params.scene)
      if (act === 'scene.next' && after[0]) found.add(after[0])
      if (act === 'game.restart' || act === 'game.end') again = true
    }
  }
  const next = after.filter((id) => found.has(id))
  return again && firstScene !== scene.id && !found.has(firstScene) ? [...next, firstScene] : next
}
