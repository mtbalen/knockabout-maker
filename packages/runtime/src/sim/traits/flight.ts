// What Bouncer and Projectile share: a velocity of their own, and settings that replace it.
import { cos, direction, sin } from '../core/index.ts'
import { type Copy, lengthOf, num, type Trait } from './common.ts'

export function fly(copy: Copy, angle: number, speed: number): void {
  copy.vx = cos(angle) * speed
  copy.vy = sin(angle) * speed
}
/**
 * The first step with this mover. A launch replaces its own speed and direction. After another mover it keeps the
 * direction. If it was still, it starts at `angle`.
 */
export function takeOff(copy: Copy, trait: Trait, angle: () => number): void {
  const speed = num(trait, 'speed')
  trait.memory.speed = speed
  if (!copy.steered) {
    const moving = lengthOf(copy.vx, copy.vy) > 0
    trait.memory.way = moving ? direction(copy.vx, copy.vy) : angle()
    fly(copy, trait.memory.way, speed)
  } else remember(copy, trait)
}
/** Its way, for when it has stopped and is given a speed again. */
export function remember(copy: Copy, trait: Trait): void {
  if (copy.vx !== 0 || copy.vy !== 0) trait.memory.way = direction(copy.vx, copy.vy)
}
/** Has a rule given the speed setting a new value? Then that is its speed, in the direction it has. */
export function changeSpeed(copy: Copy, trait: Trait): void {
  const speed = num(trait, 'speed')
  if (trait.memory.speed === speed) return
  trait.memory.speed = speed
  if (!copy.steered) fly(copy, trait.memory.way ?? copy.direction, speed)
}
