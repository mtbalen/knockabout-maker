// Which traits suit a scene. A flat scene does not say whether it is seen from above or from the side, so its Things and
// tiles tell. Pure.
import {
  decodeCells,
  type ProjectDoc,
  type Scene,
  type Thing,
  TRAITS,
  type TraitAttachment,
  type TraitType,
} from '@knockabout/model'
import { steeredIn } from '../stage/steered.ts'
import { thingsAmong } from '../stage/view-start.ts'

export const fitsView = (type: TraitType, scene: Scene) => TRAITS[type].views.includes(scene.view.kind)
/** They need down the screen to mean falling. */
const SIDE_ON: readonly TraitType[] = ['platformWalker', 'oneWayLedge']
const HOLDS: readonly TraitType[] = ['solid', 'oneWayLedge']

const has = (thing: Thing, types: readonly TraitType[]) =>
  thing.traits.some(({ type, on }) => on && types.includes(type))
/** The Things that are placed in the scene, without the one that is asked about. */
function others(project: ProjectDoc, scene: Scene, thing: Thing): Thing[] {
  const here = new Set(scene.copies.map((copy) => copy.thing))
  return project.things.filter(({ id }) => id !== thing.id && here.has(id))
}
/** Is there anything that a Platform Walker could stand on? */
export function hasGround(project: ProjectDoc, scene: Scene, thing: Thing): boolean {
  if (others(project, scene, thing).some((each) => has(each, HOLDS))) return true
  return scene.layers.some(({ tiles }) => {
    const set = tiles && project.tilesets.find(({ id }) => id === tiles.tileset)
    if (!set) return false
    const firm = new Set(set.tiles.flatMap(({ shape }, at) => (shape === 'open' ? [] : [at + 1])))
    return decodeCells(tiles.cells)?.some((tile) => firm.has(tile)) ?? false
  })
}
export function isSideOn(project: ProjectDoc, scene: Scene, thing: Thing): boolean {
  if (scene.view.kind !== 'flat') return false
  const placed = others(project, scene, thing)
  if (placed.some((each) => has(each, SIDE_ON))) return true
  if (placed.some((each) => has(each, ['topDownMover']))) return false
  return hasGround(project, scene, thing)
}
export const suits = (type: TraitType, project: ProjectDoc, scene: Scene, thing: Thing) =>
  fitsView(type, scene) && (!SIDE_ON.includes(type) || isSideOn(project, scene, thing))

/** The one that the player steers in this scene. Null if there is none, or more than one. */
export function onlyHero(project: ProjectDoc, scene: Scene, but?: Thing): Thing | null {
  const [hero, ...more] = thingsAmong(steeredIn(project, scene)).filter(({ id }) => id !== but?.id)
  return hero && more.length === 0 ? hero : null
}
/** A Chaser that follows nobody, or somebody who was deleted. It stands still, and nothing on the Stage says why. */
export function isAimless({ things, groups }: ProjectDoc, { traits }: Thing): boolean {
  const chaser = traits.find(({ type, on }) => on && type === 'chaser')
  return Boolean(chaser) && ![...things, ...groups].some(({ id }) => id === chaser?.settings.target)
}
export const aimlessIn = (project: ProjectDoc, scene: Scene): Thing | null => {
  const here = new Set(scene.copies.map(({ thing }) => thing))
  return project.things.find((thing) => here.has(thing.id) && isAimless(project, thing)) ?? null
}

export interface FirstTrait {
  /** For tests, and for the lesson, which points at them. */
  id: 'steered' | 'solid' | 'itself' | 'straight'
  type: TraitType
  words: string
  settings?: TraitAttachment['settings']
}
/** The commonest first traits, in the words of somebody who has never heard of traits. */
export function firstTraits(project: ProjectDoc, scene: Scene, thing: Thing): FirstTrait[] {
  if (thing.kind !== 'picture') return []
  const solid: FirstTrait = { id: 'solid', type: 'solid', words: 'Is solid' }
  const straight: FirstTrait = { id: 'straight', type: 'projectile', words: 'Moves straight on' }
  if (isSideOn(project, scene, thing))
    return [
      { id: 'steered', type: 'platformWalker', words: 'Runs and jumps with the keys' },
      solid,
      // It walks on the ground. A Bouncer would fly there, like a ball.
      {
        ...{ id: 'itself', type: 'platformWalker', words: 'Moves by itself, to and fro' },
        settings: { controlledBy: 'patrol' },
      },
      straight,
    ]
  return [
    { id: 'steered', type: 'topDownMover', words: 'Walks with the arrow keys' },
    solid,
    straight,
    { id: 'itself', type: 'bouncer', words: 'Moves by itself, and bounces' },
  ]
}
