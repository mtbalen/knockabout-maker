// Whom the player steers, and when the view goes with them by itself. Pure.
import {
  type CopyPlacement,
  type ProjectDoc,
  type Scene,
  type SceneId,
  type Thing,
  TRAITS,
} from '@knockabout/model'
import { produce } from 'immer'
import { type Followed, fitsView, followedIn, isOn, placedHere, thingsAmong } from './view-start.ts'

const VIEW = 'cameraTarget'
/** A Copy may differ from its Thing. */
export const isSteered = (thing: Thing, copy?: CopyPlacement): boolean =>
  thing.traits.some(({ type, settings }) => {
    const by =
      copy?.traits?.[type]?.settings?.controlledBy ??
      settings.controlledBy ??
      TRAITS[type].settings.controlledBy?.default
    return isOn(thing, copy, type) && (by === 'player1' || by === 'player2')
  })
export const steeredIn = (project: ProjectDoc, scene: Scene): Followed[] =>
  placedHere(project, scene).filter(({ thing, copy }) => isSteered(thing, copy))

/** Nobody has said anything about this scene's view: not where it starts, and not that it leaves somebody alone. */
function isUntouched(project: ProjectDoc, scene: Scene): boolean {
  const { cameraStart: at, width, height } = scene
  const { viewSize } = project
  const isMiddle = [{ width, height }, viewSize].some((of) => at.x === of.width / 2 && at.y === of.height / 2)
  return (
    isMiddle &&
    !placedHere(project, scene).some(
      ({ thing, copy }) => copy.traits?.[VIEW] || thing.traits.some(({ type }) => type === VIEW),
    )
  )
}
/**
 * After a change of a scene that was seen whole before, and is not any more: the view goes with the one Thing that the
 * player steers, or it would walk out of sight. In doubt nothing happens, and Play offers it later.
 */
export function followHero(was: ProjectDoc, now: ProjectDoc, id: SceneId): ProjectDoc {
  const [old, scene] = [was, now].map(({ scenes }) => scenes.find((each) => each.id === id))
  if (!old || !scene || !fitsView(was, old) || fitsView(now, scene) || !isUntouched(was, old)) return now
  const [hero, ...more] = thingsAmong(steeredIn(now, scene))
  if (!hero || more.length > 0) return now
  // Whoever is followed is followed in every scene. One whose view rests there on purpose must not begin to move.
  const elsewhere = now.scenes.some(
    (each) =>
      each !== scene &&
      !fitsView(now, each) &&
      followedIn(now, each).length === 0 &&
      placedHere(now, each).some(({ thing }) => thing === hero),
  )
  if (elsewhere) return now
  return produce(now, (draft) => {
    draft.things.find((each) => each.id === hero.id)?.traits.push({ type: VIEW, on: true, settings: {} })
  })
}
/** What to say if the last change made the view follow somebody. */
export function followsNow(was: ProjectDoc, now: ProjectDoc, id: SceneId): string | null {
  const names = [was, now].map((project) => {
    const scene = project.scenes.find((each) => each.id === id)
    return scene ? thingsAmong(followedIn(project, scene)).map(({ name }) => name) : []
  }) as [string[], string[]]
  const [first] = names[1]
  if (names[0].length > 0 || first === undefined) return null
  return `The scene is larger than what the player sees now, so the view follows ${first}.`
}
