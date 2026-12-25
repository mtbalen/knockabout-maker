// Until the rules, traits and collision exist, the stand-ins do nothing and a hash would prove little. These phases
// take their places and use every part of sim/core that could differ between engines: kmath, all random streams,
// input, Values, making and removing Copies, launches, heights, scene changes, text.
import { newId } from '../../packages/model/src/index.ts'
import {
  addJuice,
  burst,
  chance,
  cos,
  createCopy,
  direction,
  distance,
  hop,
  launch,
  living,
  moveTo,
  onGrid,
  playSound,
  pow,
  raise,
  removeCopy,
  restartScene,
  setHeight,
  setProperty,
  setValue,
  sin,
  spend,
  startRule,
  type WorldFor,
} from '../../packages/runtime/src/sim/core/index.ts'
import { type Phase, standardPhases } from '../../packages/runtime/src/sim/core/step.ts'

const JUICE = { preset: 'hit', strength: 3 } as const

function runRules(world: WorldFor<'rules'>): void {
  startRule(world, 'r_exercise')
  const { project } = world.game
  const all = living(world)
  const t = world.step
  for (const [i, copy] of all.entries()) {
    if (!spend(world, 'loops')) break
    const turn = t * 7.3 + i * 31
    const far = distance(copy.x, copy.y, 320, 180)
    if (chance(world, 'rules') < 0.1) launch(world, copy, direction(320 - copy.x, 180 - copy.y), far / 2)
    setProperty(world, copy, 'size', 60 + 40 * sin(turn) + pow(1.01, t % 200))
    setProperty(world, copy, 'angle', turn * cos(i))
    for (const id of Object.keys(copy.values)) {
      if (typeof copy.values[id] === 'number') setValue(world, id, far + chance(world, 'rules'), copy)
    }
    if ((t + i) % 97 === 0) setHeight(world, copy, 40 * chance(world, 'rules'), 0.5)
    if ((t + i) % 61 === 0) hop(world, copy, 24)
    if (world.input.pressed !== 0) moveTo(world, copy, world.input.pointer.x, world.input.pointer.y)
    addJuice(world, 'x_exercise', copy, JUICE)
  }
  for (const def of project.values) {
    const now = world.projectValues[def.id]
    if (typeof now === 'number') setValue(world, def.id, now + world.input.axes[0] / 127 + pow(t, 0.3))
    if (typeof now === 'string')
      setValue(
        world,
        def.id,
        newId('value', () => chance(world, 'rules')),
      )
  }
  const first = all[0]
  if (first && t % 5 === 0 && all.length < 60) createCopy(world, first.thing, first.layer, first)
  const unlucky = all[Math.floor(chance(world, 'rules') * all.length)]
  if (unlucky && all.length > 40 && t % 11 === 0) removeCopy(world, unlucky)
  if (first && t % 13 === 0) burst(world, 'puff', first)
  if (t % 17 === 0) playSound(world, 'a_none', 100 * chance(world, 'visuals'))
  if (t > 0 && t % 80 === 0) restartScene(world)
  world.pace.r_exercise = { [String(t % 9)]: t }
  world.timers = [{ name: 'Tide', left: 100 - (t % 100) }]
  for (const copy of world.copies) copy.shownText = `Copy ${copy.serial}`
}
function moveCopies(world: WorldFor<'traits'>): void {
  for (const copy of world.copies) {
    copy.x = onGrid(copy.x + copy.vx / 60)
    copy.y = onGrid(copy.y + copy.vy / 60 + chance(world, 'traits') - 0.5)
    if (copy.falling) {
      copy.vh -= 20
      copy.height = Math.max(0, onGrid(copy.height + copy.vh / 60))
      if (copy.height === 0) {
        copy.falling = false
        raise(world, 'copy.lands', copy)
      }
    }
    for (const trait of copy.traits) trait.memory.steps = (trait.memory.steps ?? 0) + 1
  }
}
function findContacts(world: WorldFor<'collision'>): void {
  const all = living(world)
  const touching = all
    .slice(1)
    .map((copy, i) => ({ a: all[i]!.serial, b: copy.serial, time: 0.5, side: null }))
  world.contacts = { began: [], touching, ended: world.contacts.touching.slice(0, 3) }
}

function fitShapes(world: WorldFor<'collision'>): void {
  for (const copy of world.copies) copy.hitLook = copy.look
}
const nothing = () => {}
/** Every phase that belongs to another folder. */
const theirs: Record<string, Phase['run']> = {
  runRules: nothing,
  moveCopies: nothing,
  findContacts: nothing,
  fitShapes: nothing,
  advanceTimers: nothing,
  takeSpeechInput: nothing,
  moveHighlight: nothing,
  setIntentions: nothing,
  partCars: nothing,
  settleCopies: nothing,
  commitSpeech: nothing,
  finishMoving: nothing,
  refreshTexts: nothing,
}
const withRuns = (runs: Record<string, Phase['run']>) => (): Phase[] =>
  standardPhases().map((phase) => ({ ...phase, run: runs[phase.name] ?? phase.run }))
/** sim/core and view alone, so that its tests do not depend on what the builders write. */
export const corePhases = withRuns(theirs)
export const exercisePhases = withRuns({ ...theirs, runRules, moveCopies, findContacts, fitShapes })
