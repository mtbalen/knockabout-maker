// What the traits share: reading settings and controls, and moving a Copy against what is Solid.
import { isAnyTrait, type SettingData, TRAITS, type TraitType, traitOfAny } from '@knockabout/model'
import { type SweepOptions, type SweepResult, sweep } from '../collision/index.ts'
import {
  type Body,
  bodyOf,
  type CopyFor,
  FALL,
  type Game,
  isHeld,
  layerOf,
  type ObstacleSide,
  onGrid,
  type ReadCopy,
  type ReadWorld,
  raise,
  sceneOf,
  spaceOf,
  type TraitFor,
  traitOf,
  viewOf,
  type WorldFor,
  wasPressed,
} from '../core/index.ts'
import { place } from './carry.ts'

export type World = WorldFor<'traits'>
export type Copy = CopyFor<'traits'>
export type Trait = TraitFor<'traits'>
type ReadTrait = { readonly type: TraitType; readonly settings: Readonly<Record<string, SettingData>> }

/** Steps in a second. */
export const RATE = 60

/** What each mover does. */
export interface Mover {
  /** It has just become the active one: its memory is empty, and the Copy's velocity is what the last one left. */
  begin?(world: World, copy: Copy, trait: Trait, before: TraitType | null): void
  /** Phase 2. Sets vx, vy and wish. */
  aim(world: World, copy: Copy, trait: Trait): void
  /** Phase 3. `dh` is this step's part of a hop or fall. `loose` is what a moving Solid can carry and push. */
  move(world: World, copy: Copy, trait: Trait, dh: number, loose: readonly Copy[]): void
}

// ---- Settings

export function num(trait: ReadTrait, name: string): number {
  const value = trait.settings[name]
  return typeof value === 'number' ? value : 0
}
export const yes = (trait: ReadTrait, name: string): boolean => trait.settings[name] === true
export function word(trait: ReadTrait, name: string): string {
  const value = trait.settings[name]
  return typeof value === 'string' ? value : ''
}
export const isOn = (copy: ReadCopy, type: TraitType): boolean => traitOf(copy, type)?.on === true
export const activeMover = (copy: Copy): Trait | null =>
  copy.traits.find((trait) => trait.on && TRAITS[trait.type].mover) ?? null
/** Is it a Copy of this Thing, of a Thing in this Group, or one with this trait on? */
export function isOf(world: ReadWorld, copy: ReadCopy, ref: string): boolean {
  if (copy.thing === ref) return true
  if (isAnyTrait(ref)) return isOn(copy, traitOfAny(ref))
  return world.game.index.groups.get(ref)?.things.includes(copy.thing) === true
}
/** Copies meet only here. In a flat scene collision ignores parallax, so only layers fixed to the screen are apart. */
export function sameSpace(world: ReadWorld, a: ReadCopy, b: ReadCopy): boolean {
  if (a.layer === b.layer) return true
  const [one, two] = [layerOf(world, a), layerOf(world, b)]
  if (!one || !two) return false
  return isFlatScene(world) ? one.fixed === two.fixed : spaceOf(one) === spaceOf(two)
}

// ---- Numbers

export const toward = (from: number, to: number, by: number): number =>
  from < to ? Math.min(to, from + by) : Math.max(to, from - by)
export const lengthOf = (x: number, y: number): number => Math.sqrt(x * x + y * y)

// ---- Views and shapes

export const isFlatScene = (world: ReadWorld): boolean => sceneOf(world).view.kind === 'flat'
/** Is this Copy on the slanted ground? Fixed layers and backdrops are flat in both views. */
export function isOnGroundPlane(world: ReadWorld, copy: ReadCopy): boolean {
  const layer = layerOf(world, copy)
  return layer !== null && viewOf(world, layer).kind === 'isometric'
}
const ORIGIN = { x: 0, y: 0, height: 0 } as const
/** Its hit shape with its edges on the grid, as collision has it. For a shape of "none", its anchor. */
export function spaceTaken(world: ReadWorld, copy: ReadCopy): Body {
  const { x, y, height } = copy
  const body = bodyOf(world, copy, ORIGIN)
  if (!body) return { x0: x, y0: y, x1: x, y1: y, z0: height, z1: height + 1, shape: 'box' }
  return {
    x0: x + onGrid(body.x0),
    y0: y + onGrid(body.y0),
    x1: x + onGrid(body.x1),
    y1: y + onGrid(body.y1),
    z0: height,
    z1: height + onGrid(body.z1),
    shape: body.shape,
  }
}

// ---- Controls

export type Role = 'left' | 'right' | 'up' | 'down' | 'action1' | 'action2'
const roles: WeakMap<Game, Map<string, string[]>> = new WeakMap()
/** The controls that a player, or with 0 any player, uses for a role. */
function controlsFor(game: Game, player: 0 | 1 | 2, role: Role): string[] {
  let known = roles.get(game)
  if (!known) {
    known = new Map()
    for (const control of game.index.controls.values()) {
      if (!control.role) continue
      for (const key of [`0${control.role}`, `${control.player}${control.role}`]) {
        known.set(key, [...(known.get(key) ?? []), control.id])
      }
    }
    roles.set(game, known)
  }
  return known.get(`${player}${role}`) ?? []
}
export const holds = (world: World, player: 0 | 1 | 2, role: Role): boolean =>
  controlsFor(world.game, player, role).some((id) => isHeld(world, id))
export const presses = (world: World, player: 0 | 1 | 2, role: Role): boolean =>
  controlsFor(world.game, player, role).some((id) => wasPressed(world, id))
/** Which player a mover listens to. 0 is nobody. */
export function playerOf(trait: ReadTrait): 0 | 1 | 2 {
  const by = word(trait, 'controlledBy')
  return by === 'player1' ? 1 : by === 'player2' ? 2 : 0
}
export interface Push {
  /** From -1 to 1. Whole numbers for keys. */
  x: number
  y: number
  stick: boolean
}
/** Where a player pushes. A stick that is off centre beats the keys. Opposite keys cancel. */
export function pushOf(world: World, player: 1 | 2): Push {
  const { axes } = world.input
  // While a question on the screen has taken Up or Down, the stick's up and down belong to it too.
  const taken = (role: Role) =>
    controlsFor(world.game, player, role).some(
      (id) => ((world.game.controls.get(id) ?? 0) & world.taken.controls) !== 0,
    )
  const across = (axes[player === 1 ? 0 : 2] ?? 0) / 127
  const down = taken('up') || taken('down') ? 0 : (axes[player === 1 ? 1 : 3] ?? 0) / 127
  if (across !== 0 || down !== 0) return { x: across, y: down, stick: true }
  const key = (role: Role) => Number(holds(world, player, role))
  return { x: key('right') - key('left'), y: key('down') - key('up'), stick: false }
}

// ---- Movement

/** This step's part of a hop or fall, along the exact arc. */
export function fallStep(copy: Copy): number {
  if (!copy.falling) return 0
  const before = copy.vh
  copy.vh -= FALL / RATE
  return (before + copy.vh) / 2 / RATE
}
/** After a sweep with a change of height: has it met something overhead, or come down? */
export function endAir(world: World, copy: Copy, result: SweepResult, dh: number): void {
  if (!copy.falling) return
  if (dh > 0) {
    if (result.hits.some((hit) => hit.side === 'higher')) copy.vh = 0
    return
  }
  const under = result.hits.find((hit) => hit.side === 'lower')
  if (under) land(world, copy, under.what)
}
export function land(world: World, copy: Copy, on: NonNullable<Copy['support']>): void {
  copy.falling = false
  copy.vh = 0
  copy.support = on
  raise(world, 'copy.lands', copy)
}
/** Loses the part of its velocity that something stopped. */
export function stopAt(copy: Copy, side: ObstacleSide): void {
  if (side === 0 || side === 180) copy.vx = 0
  if (side === 90 || side === 270) copy.vy = 0
}
/** Moves by its velocity, sliding along what it meets. */
export function slide(
  world: World,
  copy: Copy,
  dh: number,
  loose: readonly Copy[],
  options: Omit<SweepOptions, 'mode'> = {},
): void {
  const move = { dx: copy.vx / RATE, dy: copy.vy / RATE, dh }
  if (move.dx === 0 && move.dy === 0 && dh === 0) return
  const result = sweep(world, copy, move, { ...options, mode: 'axes' })
  for (const hit of result.hits) stopAt(copy, hit.side)
  place(world, copy, result, loose)
  endAir(world, copy, result, dh)
}
/** Only a fall or hop: for a Copy without a mover, or one that goes its own way along the ground. */
export function onlyFall(world: World, copy: Copy, dh: number, loose: readonly Copy[]): void {
  if (dh === 0) return
  const result = sweep(world, copy, { dx: 0, dy: 0, dh }, { mode: 'axes' })
  place(world, copy, result, loose)
  endAir(world, copy, result, dh)
}
/** The velocity it means to have, for its direction and facing. */
export function wish(copy: Copy, x: number, y: number): void {
  copy.wishX = x
  copy.wishY = y
}
/** Steps in a row that something may be asked too early: a press on step p works for a landing up to p + steps. */
export function countPress(trait: Trait, pressed: boolean, steps: number): void {
  if (pressed) trait.memory.press = steps + 2
  else if ((trait.memory.press ?? 0) > 0) trait.memory.press = (trait.memory.press as number) - 1
}
