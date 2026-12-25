// "Use Pip instead of Crab": the starter's character gets the new picture and name, and keeps what it does.
import type { ProjectDoc, Scene, Thing, ThingId } from '@knockabout/model'
import { produce } from 'immer'
import type { Command } from '../state/index.ts'
import { isOurs } from '../things/ours.ts'

export const useInstead: Command<{ picture: ThingId; of: ThingId }> = {
  id: 'looks.useInstead',
  label: (project, { picture, of }) => {
    const name = (id: ThingId) => project.things.find((thing) => thing.id === id)?.name ?? 'it'
    return `use ${name(picture)} instead of ${name(of)}`
  },
  run: (before, { picture, of }) => {
    const [was, starter] = [picture, of].map(
      (id) => before.things.find((thing) => thing.id === id)?.looks[0]?.id,
    )
    // Its own rules, for walking, speak of the character from now on. Ids are unique, so the text is enough.
    const said = (rules: ProjectDoc['sharedRules']): ProjectDoc['sharedRules'] =>
      was && starter && JSON.stringify(rules).includes(picture)
        ? JSON.parse(JSON.stringify(rules).replaceAll(picture, of).replaceAll(was, starter))
        : rules
    const project = {
      ...before,
      sharedRules: said(before.sharedRules),
      scenes: before.scenes.map((scene) => ({ ...scene, rules: said(scene.rules) })),
    }
    return produce(project, (draft) => {
      const from = draft.things.find(({ id }) => id === picture)
      const to = draft.things.find(({ id }) => id === of)
      const [look, old] = [from?.looks[0], to?.looks[0]]
      if (!from || !to || !look || !old) return
      to.name = from.name
      if (from.plural === undefined) delete to.plural
      else to.plural = from.plural
      // Rules and Copies that name the old Look go on with the new one.
      to.looks = [{ ...look, id: old.id, name: old.name }, ...from.looks.slice(1)]
      // Where the new one was placed already, it stays, and the old one goes.
      for (const scene of draft.scenes) {
        if (!scene.copies.some(({ thing }) => thing === picture)) continue
        scene.copies = scene.copies.filter(({ thing }) => thing !== of)
        for (const copy of scene.copies) if (copy.thing === picture) copy.thing = of
      }
      draft.things = draft.things.filter(({ id }) => id !== picture)
      const shown = new Set(
        draft.things
          .flatMap(({ looks }) => looks.flatMap(({ facings }) => facings))
          .flatMap((facing) => (facing && 'frames' in facing ? facing.frames.map(({ image }) => image) : [])),
      )
      const gone = old.facings.flatMap((facing) => (facing && 'frames' in facing ? facing.frames : []))
      const elsewhere = JSON.stringify({ ...draft, assets: [], things: [] })
      const unused = new Set(
        gone.map(({ image }) => image).filter((id) => !shown.has(id) && !elsewhere.includes(id)),
      )
      draft.assets = draft.assets.filter(({ id }) => !unused.has(id))
    })
  },
  where: (_, { of }) => ({ selection: { kind: 'things', ids: [of] } }),
}

export const isSteered = ({ traits }: Thing) =>
  traits.some(({ type, on }) => on && (type === 'platformWalker' || type === 'topDownMover'))
/** The character that a starter came with, if it is still ours and the new Thing does nothing yet but walk. */
export function starterToReplace(project: ProjectDoc, scene: Scene | undefined, made: Thing): Thing | null {
  if (!scene || made.traits.some(({ type }) => type !== 'platformWalker' && type !== 'topDownMover'))
    return null
  const here = new Set(scene.copies.map(({ thing }) => thing))
  const ours = project.things.filter((thing) => {
    if (thing.id === made.id || thing.name !== 'Crab' || thing.looks.length !== 1) return false
    const facing = thing.looks[0]?.facings[0]
    const image = facing && 'frames' in facing ? facing.frames[0]?.image : undefined
    const asset = project.assets.find(({ id }) => id === image)
    return here.has(thing.id) && isSteered(thing) && isOurs(asset?.author) && asset?.name === 'Crab'
  })
  return ours.length === 1 ? (ours[0] as Thing) : null
}
