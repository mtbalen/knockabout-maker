// Buttons and Draggables, by pointer and by the one highlight for keyboard and gamepad: spec 03 section 8.

import { inView, outline } from '../../view/index.ts'
import {
  copiesUnder,
  drawItemOf,
  isInView,
  layerOf,
  living,
  type ReadCopy,
  type ReadWorld,
  raise,
  thingOf,
  viewOf,
} from '../core/index.ts'
import { activeMover, type Copy, isOn, playerOf, presses, type World } from './common.ts'
import { isHeldNow } from './draggable.ts'

const isButton = (world: ReadWorld, copy: ReadCopy): boolean => thingOf(world, copy)?.kind === 'button'
/** Buttons, and what can be dragged. */
export const pressable = (world: ReadWorld, copy: ReadCopy): boolean =>
  isButton(world, copy) || isOn(copy, 'draggable')
/**
 * What a press at this point is meant for: the front Copy there that is a button or can be dragged. Other pictures on
 * top, such as a sign on a button, do not get in the way.
 */
export function pressedAt(world: World, pointer: { x: number; y: number }): ReadCopy | null {
  const under = copiesUnder(world, { x: pointer.x / 16, y: pointer.y / 16 })
  return under.find((copy) => pressable(world, copy)) ?? null
}

export function updateHighlight(world: World): void {
  const pressed = new Set<number>()
  if (!world.taken.pointer) {
    for (const pointer of world.input.pointers) {
      const copy = pointer.pressed ? pressedAt(world, pointer) : null
      if (copy && isButton(world, copy)) pressed.add(copy.serial)
    }
  }
  chooseHighlight(world)
  if (world.highlight !== null && !world.input.unseen && presses(world, 0, 'action1')) {
    const copy = world.copies.find(({ serial }) => serial === world.highlight)
    if (copy && isButton(world, copy)) pressed.add(copy.serial)
  }
  for (const copy of world.copies) if (pressed.has(copy.serial)) raise(world, 'button.pressed', copy)
}

function chooseHighlight(world: World): void {
  const all = living(world)
  // A player who walks or drives has no use for it.
  if (all.some((copy) => playerDrives(copy))) {
    world.highlight = null
    return
  }
  const places = all.flatMap((copy) => {
    const button = isButton(world, copy)
    const choosable = copy.visible && layerOf(world, copy)?.visible && (button || isOn(copy, 'draggable'))
    return choosable && isInView(world, copy) ? [{ copy, button, ...middleOf(world, copy) }] : []
  })
  const now = places.find(({ copy }) => copy.serial === world.highlight)
  if (!now) {
    const buttons = places
      .filter(({ button }) => button)
      .sort((a, b) => a.y - b.y || a.x - b.x || a.copy.serial - b.copy.serial)
    world.highlight = (buttons[0] ?? places[0])?.copy.serial ?? null
    return
  }
  // While it is carried, the directions move it.
  if (isHeldNow(now.copy)) return
  // The first direction shows where it is.
  if (world.input.unseen) return
  const across = Number(presses(world, 0, 'right')) - Number(presses(world, 0, 'left'))
  const down = Number(presses(world, 0, 'down')) - Number(presses(world, 0, 'up'))
  if (across === 0 && down === 0) return
  let best = now
  let least = Number.POSITIVE_INFINITY
  for (const place of places) {
    const [dx, dy] = [place.x - now.x, place.y - now.y]
    const forward = across !== 0 ? dx * across : dy * down
    const aside = Math.abs(across !== 0 ? dy : dx)
    // That way means nearer to that way than to any other.
    if (forward <= 0 || aside > forward) continue
    const far = dx * dx + dy * dy
    if (far < least) {
      best = place
      least = far
    }
  }
  world.highlight = best.copy.serial
}
function playerDrives(copy: Copy): boolean {
  const mover = activeMover(copy)
  return mover !== null && playerOf(mover) !== 0
}
/** The middle of its outline, in pixels of the view. */
function middleOf(world: World, copy: Copy): { x: number; y: number } {
  const layer = layerOf(world, copy)
  if (!layer) return { x: copy.x, y: copy.y }
  const { x0, y0, x1, y1 } = outline(viewOf(world, layer), drawItemOf(world, copy).box)
  const parallax = layer.fixed ? { x: 0, y: 0 } : layer.parallax
  return inView({ x: (x0 + x1) / 2, y: (y0 + y1) / 2 }, world.camera, world.game.project.viewSize, parallax)
}
