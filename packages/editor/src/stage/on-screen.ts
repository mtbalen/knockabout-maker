// A counter belongs on the screen, not in the scene: where the view moves, it would be left behind.
import {
  type CopyPlacement,
  type Layer,
  newId,
  type ProjectDoc,
  type Scene,
  type Thing,
} from '@knockabout/model'
import { type ScreenPoint, toScreen } from '@knockabout/runtime/view'
import { isGround, layerOf, layerShift, onLayer, viewFor } from './geometry.ts'

/** Words that show a Value, such as "Score [Score]". */
export const isCounter = ({ text }: Pick<Thing, 'text'>, own?: CopyPlacement['text']) => {
  const says = own ?? text?.content
  return text !== undefined && typeof says === 'object' && says !== null
}
/** Does the view of this scene follow something? One no larger than the view, that shows nothing beyond it, rests. */
export function viewMoves({ things, scenes, viewSize }: ProjectDoc, scene: Scene): boolean {
  const { width, height, view, layers, copies } = scene
  const fits = view.kind === 'flat' && width <= viewSize.width && height <= viewSize.height
  const ground = new Set(layers.filter(isGround).map(({ id }) => id))
  return things.some((thing) => {
    const follows = thing.traits.find(({ type, on }) => type === 'cameraTarget' && on)
    if (!follows || (fits && follows.settings.keepInside !== false)) return false
    // Those that are placed nowhere are made by rules, and that may be here.
    return scenes.some((each) => each.copies.some((copy) => copy.thing === thing.id))
      ? copies.some((copy) => copy.thing === thing.id && ground.has(copy.layer))
      : true
  })
}

/** The front layer that stays on the screen and can be used. If there is none: a new one, which the scene does not have yet. */
export function screenLayer({ layers }: Scene, random: () => number): Layer {
  const known = layers.findLast(
    ({ fixed, visible, editor }) => fixed && visible && !editor?.locked && !editor?.hidden,
  )
  if (known) return known
  const names = new Set(layers.map(({ name }) => name.toLowerCase()))
  let name = 'Scores'
  for (let n = 2; names.has(name.toLowerCase()); n++) name = `Scores ${n}`
  return {
    ...{ id: newId('layer', random), name, fixed: true },
    ...{ parallax: { x: 1, y: 1 }, opacity: 100, visible: true },
  }
}
/** Where a new Copy goes: on the chosen layer, or on the screen if it is a counter. */
export const layerFor = (scene: Scene, thing: Thing, chosen: Layer, random: () => number): Layer =>
  isCounter(thing) && !chosen.fixed ? screenLayer(scene, random) : chosen
/** The scene with that layer, if it is new. */
export const withLayer = (scene: Scene, layer: Layer): Scene =>
  scene.layers.some(({ id }) => id === layer.id) ? scene : { ...scene, layers: [...scene.layers, layer] }

/** The same place on the picture, as a point of another layer. */
export function acrossLayers(
  project: ProjectDoc,
  scene: Scene,
  { x, y, height = 0 }: Pick<CopyPlacement, 'x' | 'y' | 'height'>,
  from: Layer,
  to: Layer,
): ScreenPoint {
  if (from.id === to.id) return { x, y }
  const [at, shift] = [toScreen(viewFor(scene, from), { x, y }, height), layerShift(project, scene, from)]
  return onLayer(project, scene, to, { x: at.x + shift.x, y: at.y + shift.y })
}
/** Those Copies that would leave the screen as the view moves. */
export const leftBehind = (
  project: ProjectDoc,
  scene: Scene,
  thing: Thing,
  copies: readonly CopyPlacement[],
) =>
  viewMoves(project, scene)
    ? copies.filter((copy) => isCounter(thing, copy.text) && !layerOf(scene, copy).fixed)
    : []
/** The nearest place where all of its words are on the screen. */
export function insideScreen(
  { viewSize }: ProjectDoc,
  { text }: Thing,
  { x, y }: ScreenPoint,
  size = 100,
): ScreenPoint {
  const inside = (at: number, long: number, all: number) => {
    const half = (long * size) / 200
    return half * 2 >= all ? all / 2 : Math.round(Math.min(all - half, Math.max(half, at)))
  }
  return { x: inside(x, text?.width ?? 0, viewSize.width), y: inside(y, text?.height ?? 0, viewSize.height) }
}
/** On the screen where it is seen now, or at the edge if it starts outside the view. */
export function onScreen(
  project: ProjectDoc,
  scene: Scene,
  thing: Thing,
  copy: CopyPlacement,
  to: Layer,
): Pick<CopyPlacement, 'layer' | 'x' | 'y'> & { height: undefined } {
  const at = acrossLayers(project, scene, copy, layerOf(scene, copy), to)
  return { layer: to.id, ...insideScreen(project, thing, at, copy.size), height: undefined }
}
