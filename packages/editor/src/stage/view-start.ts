// Where the view of a scene starts, and what it follows: spec 04 section 3.1, spec 03 on Camera Target.
import {
  type CopyPlacement,
  type ProjectDoc,
  type Scene,
  type SettingData,
  type Thing,
  TRAITS,
  type TraitType,
} from '@knockabout/model'
import { type GroundPoint, type ScreenPoint, toGround, toScreen } from '@knockabout/runtime/view'

const TYPE = 'cameraTarget'
/** A Copy may differ from its Thing. */
export const isOn = (thing: Thing, copy: CopyPlacement | undefined, type: TraitType) =>
  copy?.traits?.[type]?.on ?? thing.traits.find((trait) => trait.type === type)?.on ?? false
const hasOn = (thing: Thing, copy: CopyPlacement) =>
  thing.traits.some(({ type }) => type === TYPE) && isOn(thing, copy, TYPE)

export interface Followed {
  thing: Thing
  copy: CopyPlacement
}
/** Things that can be followed here: those with a Copy on a layer that moves with the scene. */
export function placedHere(project: ProjectDoc, scene: Scene): Followed[] {
  const things = new Map(project.things.map((thing) => [thing.id, thing]))
  const ground = new Set(
    scene.layers.flatMap(({ id, fixed, parallax: { x, y } }) => (!fixed && x === 1 && y === 1 ? id : [])),
  )
  return scene.copies.flatMap((copy) => {
    const thing = things.get(copy.thing)
    return thing && ground.has(copy.layer) ? { thing, copy } : []
  })
}
export const followedIn = (project: ProjectDoc, scene: Scene): Followed[] =>
  placedHere(project, scene).filter(({ thing, copy }) => hasOn(thing, copy))
/** The Things among them, each once. */
export const thingsAmong = (list: readonly Followed[]): Thing[] => [
  ...new Set(list.map(({ thing }) => thing)),
]

/** All of the scene is seen at once, so its view has nowhere to go. */
export const fitsView = ({ viewSize }: ProjectDoc, { view, width, height }: Scene) =>
  view.kind === 'flat' && width <= viewSize.width && height <= viewSize.height

const clamp = (n: number, least: number, most: number) => Math.min(most, Math.max(least, n))
/** The nearest place, on the picture, where the view shows nothing beyond a flat scene, or where an isometric one has its middle on the ground. As the engine does it. */
export function heldInside({ viewSize }: ProjectDoc, scene: Scene, at: ScreenPoint): ScreenPoint {
  const { view, width, height } = scene
  if (view.kind === 'flat') {
    const within = (n: number, seen: number, all: number) =>
      all <= seen ? all / 2 : clamp(n, seen / 2, all - seen / 2)
    return { x: within(at.x, viewSize.width, width), y: within(at.y, viewSize.height, height) }
  }
  const ground = toGround(view, at, 0)
  return toScreen(view, { x: clamp(ground.x, 0, width), y: clamp(ground.y, 0, height) }, 0)
}

const known = new WeakMap<Scene, { project: ProjectDoc; start: GroundPoint }>()
/**
 * The point of the ground at the middle of the view as the scene begins. What is followed decides it: in its first step
 * the engine jumps there. Only without that does the scene's own number count.
 */
export function viewStart(project: ProjectDoc, scene: Scene): GroundPoint {
  const last = known.get(scene)
  if (last?.project.things === project.things && last.project.viewSize === project.viewSize) return last.start
  const start = findStart(project, scene)
  known.set(scene, { project, start })
  return start
}
function findStart(project: ProjectDoc, scene: Scene): GroundPoint {
  const followed = followedIn(project, scene)
  const [first] = followed
  if (!first) return scene.cameraStart
  const say = <T extends SettingData>({ thing, copy }: Followed, key: string) =>
    (copy.traits?.[TYPE]?.settings?.[key] ??
      thing.traits.find(({ type }) => type === TYPE)?.settings[key] ??
      TRAITS[TYPE].settings[key]?.default) as T
  let at = { x: 0, y: 0 }
  for (const each of followed) {
    const { x, y, height = 0, facing = 0 } = each.copy
    const ahead = say<number>(each, 'lookAhead')
    const turn = (facing * Math.PI) / 180
    const seen = toScreen(
      scene.view,
      { x: x + Math.cos(turn) * ahead, y: y + Math.sin(turn) * ahead },
      height,
    )
    at = { x: at.x + seen.x / followed.length, y: at.y + seen.y / followed.length }
  }
  // With several, the first one's settings count.
  if (say<boolean>(first, 'keepInside')) at = heldInside(project, scene, at)
  return toGround(scene.view, at, 0)
}

const seen = new WeakMap<ProjectDoc, Map<string, ProjectDoc>>()
/** For the renderer, which draws layers that stay on the screen where `cameraStart` says: the same game, with the true start. */
export function asItStarts(project: ProjectDoc, scene: Scene): ProjectDoc {
  const start = viewStart(project, scene)
  if (start === scene.cameraStart) return project
  const all = seen.get(project) ?? new Map<string, ProjectDoc>()
  seen.set(project, all)
  const last = all.get(scene.id)
  if (last) return last
  const scenes = project.scenes.map((each) => (each.id === scene.id ? { ...each, cameraStart: start } : each))
  const next = { ...project, scenes }
  all.set(scene.id, next)
  return next
}
