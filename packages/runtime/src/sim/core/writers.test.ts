// Checked by `tsc -b`: each @ts-expect-error fails the build if TypeScript ever allows the line below it.
import { expect, it } from 'vitest'
import { sweep } from '../collision/index.ts'
import type { ReadWorld, World, WorldFor } from './world.ts'

export function traitsMay(world: WorldFor<'traits'>): void {
  for (const copy of world.copies) {
    copy.x = 1
    for (const trait of copy.traits) trait.memory.left = 3
    // @ts-expect-error Values belong to sim/core: use setValue().
    copy.values = {}
    // @ts-expect-error Read-only all the way down.
    copy.values.v_health = 1
    // @ts-expect-error Switches belong to sim/core: use setTrait().
    if (copy.traits[0]) copy.traits[0].on = false
  }
  // @ts-expect-error Contacts belong to sim/collision.
  world.contacts = { began: [], touching: [], ended: [] }
  sweep(world, world.copies[0]!, { dx: 1, dy: 0, dh: 0 }, { mode: 'axes' })
  // @ts-expect-error Only a sweep adds hits. They are never replaced.
  world.hits = []
  // @ts-expect-error Copies are made with createCopy() and removed with removeCopy().
  world.copies.push()
}
export function rulesMay(world: WorldFor<'rules'>): void {
  world.timers = []
  world.speech.choice = 1
  for (const copy of world.copies) {
    copy.shownText = ''
    // @ts-expect-error Positions belong to sim/traits: use moveTo().
    copy.x = 1
  }
}
export function collisionMay(world: WorldFor<'collision'>): void {
  world.contacts.began.push({ a: 1, b: 2, time: 0, side: null })
  // @ts-expect-error The step belongs to sim/core.
  world.step++
}
export function lookersMay(world: ReadWorld): void {
  // @ts-expect-error A sweep writes down what it meets, so those who only look cannot call it.
  sweep(world, world.copies[0]!, { dx: 1, dy: 0, dh: 0 }, { mode: 'axes' })
  // @ts-expect-error The presenter writes nothing.
  world.camera.x = 1
}
export function theCoreMayPassItsWorld(world: World): void {
  traitsMay(world)
  rulesMay(world)
  collisionMay(world)
  lookersMay(world)
}
it('is a check for the compiler', () => {
  expect(theCoreMayPassItsWorld).toBeTypeOf('function')
})
