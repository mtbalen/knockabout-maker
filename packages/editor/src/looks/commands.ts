// Every edit of a drawing. The pixels are in a file of the project; the document names the file.
import type { Asset, Frame, Look, LookId, ProjectDoc } from '@knockabout/model'
import { type Draft, produce } from 'immer'
import type { AnyCommand, Command, Place } from '../state/index.ts'

/** One frame of a Look. */
export interface Spot {
  look: LookId
  facing: number
  frame: number
}
type Setting = Partial<Pick<Look, 'density' | 'anchor' | 'shape' | 'solidHeight'>>

export const ownerOf = (project: ProjectDoc, look: LookId) =>
  project.things.find(({ looks }) => looks.some(({ id }) => id === look))
export const lookOf = (project: ProjectDoc, id: LookId) =>
  project.things.flatMap(({ looks }) => looks).find((look) => look.id === id)
export const framesOf = (look: Look | undefined, facing: number): readonly Frame[] => {
  const found = look?.facings[facing]
  return found && 'frames' in found ? found.frames : []
}
export const frameAt = (project: ProjectDoc, { look, facing, frame }: Spot): Frame | undefined =>
  framesOf(lookOf(project, look), facing)[frame]

const nameOf = (project: ProjectDoc, look: LookId) => ownerOf(project, look)?.name ?? 'it'
const lookAt = (_: ProjectDoc, { look }: { look: LookId }): Place => ({
  selection: { kind: 'look', id: look },
})

/** Is the file still wanted, by a frame, tiles, a backdrop or a rule? Ids are unique, so its id is looked for. */
const isUsed = (project: ProjectDoc, id: string) =>
  JSON.stringify({ ...project, assets: [] }).includes(`"${id}"`)
export const dropUnused = (project: ProjectDoc, ids: readonly string[]): ProjectDoc => {
  const gone = new Set(ids.filter((id) => !isUsed(project, id)))
  return gone.size === 0 ? project : { ...project, assets: project.assets.filter(({ id }) => !gone.has(id)) }
}

/** What was done, as Undo says it. "draw on Hero". */
export type Deed =
  | 'draw on'
  | 'rub out on'
  | 'fill in'
  | 'move part of'
  | 'clear part of'
  | 'paste into'
  | 'flip'
  | 'resize'
  | 'bring a picture into'
  | 'make a see-through background for'
  | 'clear'

/** The name that a Thing gets from its picture, if it still has the one that it began with. */
export interface NewName {
  from: string
  to: string
}
/** Puts another picture in a frame. The old file goes, if nothing else shows it. */
export const putPicture: Command<{
  at: Spot
  deed: Deed
  asset: Asset
  frame: Frame
  set?: Setting
  name?: NewName
}> = {
  id: 'looks.putPicture',
  label: (project, { at, deed }) => `${deed} ${nameOf(project, at.look)}`,
  run(project, { at, asset, frame, set, name }) {
    const old = frameAt(project, at)
    if (!old) return project
    const next = produce(project, (draft) => {
      const thing = draft.things.find(({ looks }) => looks.some(({ id }) => id === at.look))
      const look = thing?.looks.find(({ id }) => id === at.look)
      const facing = look?.facings[at.facing]
      if (!look || !facing || !('frames' in facing)) return
      if (!draft.assets.some(({ id }) => id === asset.id)) draft.assets.push(asset)
      facing.frames[at.frame] = { ...frame, ...(old.hold === undefined ? {} : { hold: old.hold }) }
      if (set) Object.assign(look, set)
      if (thing && name && thing.name === name.from) thing.name = name.to
    })
    return old.image === frame.image ? next : dropUnused(next, [old.image])
  },
  where: (project, { at }) => lookAt(project, at),
}

/** The name over the drawing. Undo stays with the drawing, where it was typed. */
export const nameDrawing: Command<{ look: LookId; name: string }> = {
  id: 'looks.name',
  label: (project, { look, name }) => `rename ${nameOf(project, look)} to ${name}`,
  run: (project, { look, name }) =>
    produce(project, (draft) => {
      const thing = draft.things.find(({ looks }) => looks.some(({ id }) => id === look))
      if (thing) thing.name = name
    }),
  where: lookAt,
}

const editLook = (project: ProjectDoc, id: LookId, run: (look: Draft<Look>) => void) =>
  produce(project, (draft) => {
    const look = draft.things.flatMap(({ looks }) => looks).find((each) => each.id === id)
    if (look) run(look)
  })
const editFrames = (project: ProjectDoc, { look, facing }: Strip, run: (frames: Frame[]) => void) =>
  editLook(project, look, ({ facings }) => {
    const found = facings[facing]
    if (found && 'frames' in found) run(found.frames)
  })
/** The frames of one direction of a Look. */
export interface Strip {
  look: LookId
  facing: number
}
/** Spec 04 section 6. */
export const MOST_FRAMES = 64

/** Frames may show a picture that is there already: a copied one gets its own at the first stroke. */
export const addFrames: Command<{
  in: Strip
  to: number
  frames: readonly Frame[]
  assets?: readonly Asset[]
  /** Several at once are a walk. */
  walk?: boolean
}> = {
  id: 'looks.addFrames',
  label: (project, { in: { look }, walk }) =>
    walk ? `make ${nameOf(project, look)} walk` : `add a frame to ${nameOf(project, look)}`,
  run: (project, { in: strip, to, frames, assets = [] }) =>
    framesOf(lookOf(project, strip.look), strip.facing).length + frames.length > MOST_FRAMES
      ? project
      : editFrames({ ...project, assets: [...project.assets, ...assets] }, strip, (all) => {
          all.splice(to, 0, ...frames.map((frame) => ({ ...frame })))
        }),
  where: (project, args) => lookAt(project, args.in),
}
/** One always stays. */
export const deleteFrame: Command<{ in: Strip; frame: number }> = {
  id: 'looks.deleteFrame',
  label: (project, { in: { look }, frame }) => `delete frame ${frame + 1} of ${nameOf(project, look)}`,
  run(project, { in: strip, frame }) {
    const old = framesOf(lookOf(project, strip.look), strip.facing)
    const gone = old[frame]
    if (!gone || old.length < 2) return project
    const next = editFrames(project, strip, (frames) => {
      frames.splice(frame, 1)
    })
    return dropUnused(next, [gone.image])
  },
  where: (project, args) => lookAt(project, args.in),
}
export const moveFrame: Command<{ in: Strip; from: number; to: number }> = {
  id: 'looks.moveFrame',
  label: (project, { in: { look }, from }) => `move frame ${from + 1} of ${nameOf(project, look)}`,
  run: (project, { in: strip, from, to }) =>
    editFrames(project, strip, (frames) => {
      const [frame] = frames.splice(from, 1)
      if (frame) frames.splice(to, 0, frame)
    }),
  where: (project, args) => lookAt(project, args.in),
}
export const holdFrame: Command<{ in: Strip; frame: number; hold: number }> = {
  id: 'looks.holdFrame',
  label: (project, { in: { look }, frame }) => `hold frame ${frame + 1} of ${nameOf(project, look)}`,
  run: (project, { in: strip, frame, hold }) =>
    editFrames(project, strip, (frames) => {
      const found = frames[frame]
      if (!found) return
      if (hold === 1) delete found.hold
      else found.hold = hold
    }),
  where: (project, args) => lookAt(project, args.in),
}
export const setTiming: Command<{ look: LookId; set: Partial<Pick<Look, 'fps' | 'repeats'>> }> = {
  id: 'looks.setTiming',
  label: (project, { look }) => `change how ${nameOf(project, look)} moves`,
  run: (project, { look, set }) =>
    editLook(project, look, (found) => {
      Object.assign(found, set)
    }),
  where: lookAt,
}
export const setShape: Command<{ look: LookId; set: Setting }> = {
  id: 'looks.setShape',
  label: (project, { look }) => `change the shape of ${nameOf(project, look)}`,
  run: (project, { look, set }) =>
    editLook(project, look, (found) => {
      Object.assign(found, set)
    }),
  where: lookAt,
}
/** Other paper for every frame at once, because a Look has one anchor for them all. */
export const resizeLook: Command<{
  look: LookId
  pictures: readonly { facing: number; frame: number; to: Frame; asset: Asset }[]
  set: Setting
}> = {
  id: 'looks.resize',
  label: (project, { look }) => `resize ${nameOf(project, look)}`,
  run(project, { look, pictures, set }) {
    const old = pictures.flatMap(
      ({ facing, frame }) => frameAt(project, { look, facing, frame })?.image ?? [],
    )
    const next = produce(project, (draft) => {
      const found = draft.things.flatMap(({ looks }) => looks).find(({ id }) => id === look)
      if (!found) return
      for (const { facing, frame, to, asset } of pictures) {
        const strip = found.facings[facing]
        const was = strip && 'frames' in strip ? strip.frames[frame] : undefined
        if (!strip || !('frames' in strip) || !was) continue
        if (!draft.assets.some(({ id }) => id === asset.id)) draft.assets.push(asset)
        strip.frames[frame] = { ...to, ...(was.hold === undefined ? {} : { hold: was.hold }) }
      }
      Object.assign(found, set)
    })
    return dropUnused(next, old)
  },
  where: lookAt,
}

export const DRAWING_COMMANDS: readonly AnyCommand[] = [
  ...[putPicture, nameDrawing, addFrames, deleteFrame, moveFrame, holdFrame, setTiming, setShape, resizeLook],
]
