// Fading in, and running out of time. sim/core keeps the picture of a removed Copy while it fades out.
import { raise, removeAtEnd, toSteps, traitOf } from '../core/index.ts'
import { type Copy, num, type World, word } from './common.ts'

// Memory:
//   time    steps since its time began
//   steps   how long the fade in is, while it lasts
//   to      the opacity it fades in to
//   shown   the opacity it was last given here

/** Phase 2. Its time is up before the rules of the step, which can still save it. */
export function countTime(world: World, copy: Copy): void {
  const trait = traitOf(copy, 'fades')
  if (!trait) return
  const { memory } = trait
  if (!trait.on || word(trait, 'start') !== 'afterTime') {
    delete memory.time
    return
  }
  if (trait.requests.includes('restart')) memory.time = 0
  memory.time = (memory.time ?? 0) + 1
  if (memory.time < toSteps(num(trait, 'after'), 1)) return
  raise(world, 'fades.timeUp', copy)
  removeAtEnd(world, copy, 'fades')
}
/** Phase 7. From nothing to its own opacity. If a rule sets the opacity meanwhile, the rule wins. */
export function fadeIn(copy: Copy): void {
  const trait = traitOf(copy, 'fades')
  if (!trait) return
  const { memory } = trait
  if (copy.age === 0 && trait.on && toSteps(num(trait, 'fadeIn')) > 0) {
    memory.steps = toSteps(num(trait, 'fadeIn'))
    memory.to = copy.opacity
    memory.shown = copy.opacity
  }
  if (memory.steps === undefined) return
  const to = memory.to ?? 100
  const untouched = copy.opacity === memory.shown
  if (untouched) copy.opacity = trait.on && copy.age < memory.steps ? (to * copy.age) / memory.steps : to
  if (untouched && trait.on && copy.age < memory.steps) memory.shown = copy.opacity
  else {
    delete memory.steps
    delete memory.to
    delete memory.shown
  }
}
