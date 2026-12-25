// One entry for each action of the catalogue: spec 02 sections 10 and 12. Each acts once, on the Copies in run.cells,
// and says whether it did anything, because an action that does nothing has no juice. How often is decided in act.ts.
import {
  ACTION_BY_ID,
  type CopyWrite,
  type Ending,
  isGroupId,
  isTraitType,
  type LayerId,
  type SettingData,
  type ThingId,
  type TraitType,
  type ValueData,
  type ValueRef,
} from '@knockabout/model'
import {
  askTrait,
  asText,
  burst,
  chance,
  cos,
  createCopy,
  direction,
  driveTo,
  drop,
  endGame,
  forgetSaved,
  goToNextScene,
  goToScene,
  hop,
  keepInside,
  launch,
  moveTo,
  playMusic,
  playSound,
  type ReadCopy,
  removeCopy,
  report,
  restartGame,
  restartScene,
  SPEECH_LINES,
  sceneOf,
  sendHome,
  setHeight,
  setLookSpeed,
  setMusicVolume,
  setProperty,
  setSetting,
  setText,
  setTrait,
  settleNew,
  setValue,
  setVisible,
  shake,
  showLook,
  sin,
  spaceOf,
  stop,
  stopSounds,
  thingOf,
  toFront,
  traitOf,
  turnTo,
  zoomCamera,
} from '../core/index.ts'
import type { Step } from './compile.ts'
import { arg, CLOSED, copyAt, lookShown, num, word } from './conditions.ts'
import { valueNow } from './reads.ts'
import type { Run } from './run.ts'
import { somewhere } from './somewhere.ts'
import { startTimer, stopTimer } from './timers.ts'

/** False: it did nothing. */
export type ActionDef = (run: Run, step: Step) => boolean | ReadCopy

// ---- Reading and changing

/** What rules may do to a living Copy. A removed one can be read, but writing to it does nothing. */
const on =
  (work: (run: Run, copy: RuleCopy, step: Step) => unknown): ActionDef =>
  (run, step) => {
    const copy = copyAt(run, step, 'who') as RuleCopy
    return copy.removed ? false : work(run, copy, step) !== false
  }
type RuleCopy = Run['world']['copies'][number]
/** Something about the game, not about a Copy. */
const game =
  (work: (run: Run, step: Step) => unknown): ActionDef =>
  (run, step) =>
    work(run, step) !== false
const text = (run: Run, step: Step, name: string) => asText(arg(run, step, name))

/** The point this far in front, along the drawn facing. */
function ahead(copy: ReadCopy, by: number): { x: number; y: number } {
  if (by === 0) return { x: copy.x, y: copy.y }
  return { x: copy.x + cos(copy.facing) * by, y: copy.y + sin(copy.facing) * by }
}
/** Null at one's own position, which is in no direction. */
const towards = (copy: ReadCopy, x: number, y: number): number | null =>
  copy.x === x && copy.y === y ? null : direction(x - copy.x, y - copy.y)

function launchAt(run: Run, copy: ReadCopy, way: number | null, speed: number): void {
  // At its own position it stops, and keeps its direction: spec 03 section 6.
  launch(run.world, copy, way, way === null ? 0 : speed)
}
function change(run: Run, step: Step, to: (now: ValueData) => ValueData): boolean {
  const { value } = step.raw.value as ValueRef
  const copy = step.at.value === undefined ? null : copyAt(run, step, 'value')
  if (copy?.removed) return false
  const now = valueNow(run, value, copy)
  if (now === null) return false
  setValue(run.world, value, to(now), copy)
  return valueNow(run, value, copy) !== now
}
const READ: Readonly<Record<CopyWrite, (copy: ReadCopy) => number | boolean>> = {
  x: (copy) => copy.x,
  y: (copy) => copy.y,
  angle: (copy) => copy.angle,
  size: (copy) => copy.size,
  opacity: (copy) => copy.opacity,
  fill: (copy) => copy.fill,
  z: (copy) => copy.z,
  speedX: (copy) => copy.vx,
  speedY: (copy) => copy.vy,
  flipX: (copy) => copy.flipX,
  flipY: (copy) => copy.flipY,
}
function put(
  run: Run,
  copy: ReadCopy,
  property: CopyWrite,
  to: (now: number | boolean) => ValueData,
): boolean {
  const now = READ[property](copy)
  setProperty(run.world, copy, property, to(now))
  return READ[property](copy) !== now
}

// ---- Create

/** The Thing itself, or one member of the Group by chance. A Group with no Things makes nothing. */
function thingToMake(run: Run, ref: string): ThingId | null {
  if (!isGroupId(ref)) return ref
  const members = [...run.membersOf(ref)]
  if (members.length === 0) return null
  return members[Math.floor(chance(run.world, 'rules') * members.length)] ?? null
}
function make(
  run: Run,
  ref: string,
  layer: (thing: ThingId) => LayerId | null,
  at: Place,
  maker?: ReadCopy,
): ReadCopy | false {
  const thing = thingToMake(run, ref)
  const where = thing === null ? null : layer(thing)
  if (thing === null || where === null) return false
  const copy = createCopy(run.world, thing, where, at, maker)
  if (!copy) return false
  run.made(copy)
  return copy
}
interface Place {
  x: number
  y: number
  height: number
}
/** Where the Thing is first placed in this scene, else the front ground layer, else the front one. */
function usualLayer(run: Run, thing: ThingId): LayerId | null {
  const { copies, layers } = sceneOf(run.world)
  const here = (id: LayerId) => layers.some((layer) => layer.id === id)
  const placed = copies.find((copy) => copy.thing === thing && here(copy.layer))
  if (placed) return placed.layer
  const front = layers.findLast((layer) => spaceOf(layer) === 'ground') ?? layers.at(-1)
  return front?.id ?? null
}

// ---- Speech

function say(run: Run, step: Step, name: string, choices: string[]): void {
  const { speech } = run.world
  if (speech.queue.length >= SPEECH_LINES) run.runaway('speech')
  const who = copyAt(run, step, 'who')
  speech.queue.push({
    box: speech.nextBox++,
    speaker: who.serial,
    thing: who.thing,
    text: text(run, step, 'text'),
    name,
    choices,
    waits: word(step, 'freeze') !== 'sceneCarriesOn',
  })
}

// ---- Traits

const traitIn = (step: Step) => word(step, 'trait') as TraitType
const isOn = (copy: ReadCopy, type: TraitType) => traitOf(copy, type)?.on === true
function switchTrait(run: Run, copy: ReadCopy, type: TraitType, to: boolean): boolean {
  const before = isOn(copy, type)
  setTrait(run.world, copy, type, to)
  return isOn(copy, type) !== before
}

// ---- The catalogue

const OWN: Readonly<Record<string, ActionDef>> = {
  // Create and remove
  'copy.create': (run, step) => {
    const at = copyAt(run, step, 'at')
    const front = ahead(at, num(run, step, 'ahead'))
    const [x, y] = [front.x + num(run, step, 'dx'), front.y + num(run, step, 'dy')]
    return make(run, word(step, 'thing'), () => at.layer, { x, y, height: at.height }, at)
  },
  'copy.createAt': (run, step) => {
    const given = step.raw.layer
    const known = sceneOf(run.world).layers.find((layer) => layer.id === given)
    const at = { x: num(run, step, 'x'), y: num(run, step, 'y'), height: 0 }
    return make(run, word(step, 'thing'), (thing) => known?.id ?? usualLayer(run, thing), at)
  },
  'copy.createSomewhere': (run, step) => {
    const nowhere = { x: 0, y: 0, height: 0 }
    const copy = make(run, word(step, 'thing'), (thing) => usualLayer(run, thing), nowhere)
    if (!copy) return false
    const { x, y } = somewhere(run, copy, word(step, 'where'), true)
    settleNew(copy, x, y)
    return copy
  },
  'copy.remove': on(({ world }, copy) => removeCopy(world, copy)),
  // Place
  'copy.moveTo': on((run, copy, step) => moveTo(run.world, copy, num(run, step, 'x'), num(run, step, 'y'))),
  'copy.moveToCopy': on((run, copy, step) => {
    const { x, y } = ahead(copyAt(run, step, 'target'), num(run, step, 'ahead'))
    moveTo(run.world, copy, x, y)
  }),
  'copy.moveSomewhere': on((run, copy, step) => {
    const { x, y } = somewhere(run, copy, word(step, 'where'), false)
    moveTo(run.world, copy, x, y)
    // On the ground. In a flat scene, height means nothing.
    if (sceneOf(run.world).view.kind === 'isometric') setHeight(run.world, copy, 0)
  }),
  'copy.moveBy': on((run, copy, step) => {
    moveTo(run.world, copy, copy.x + num(run, step, 'dx'), copy.y + num(run, step, 'dy'))
  }),
  'copy.sendHome': on(({ world }, copy) => sendHome(world, copy)),
  'copy.keepInside': on(({ world }, copy) => {
    const { x, y } = copy
    keepInside(world, copy)
    return copy.x !== x || copy.y !== y
  }),
  // Aim and launch
  'copy.pointAt': on((run, copy, step) => {
    const { x, y } = copyAt(run, step, 'target')
    const way = towards(copy, x, y)
    if (way === null) return false
    turnTo(run.world, copy, way)
    return true
  }),
  'copy.pointAtPosition': on((run, copy, step) => {
    const way = towards(copy, num(run, step, 'x'), num(run, step, 'y'))
    if (way === null) return false
    turnTo(run.world, copy, way)
    return true
  }),
  'copy.turn': on((run, copy, step) => turnTo(run.world, copy, num(run, step, 'direction'))),
  'copy.launch': on((run, copy, step) => {
    launch(run.world, copy, num(run, step, 'direction'), num(run, step, 'speed'))
  }),
  'copy.launchTowards': on((run, copy, step) => {
    const { x, y } = copyAt(run, step, 'target')
    const way = towards(copy, x, y)
    const away = word(step, 'way') === 'away'
    launchAt(run, copy, way !== null && away ? way + 180 : way, num(run, step, 'speed'))
  }),
  'copy.launchTo': on((run, copy, step) => {
    const way = towards(copy, num(run, step, 'x'), num(run, step, 'y'))
    launchAt(run, copy, way, num(run, step, 'speed'))
  }),
  'copy.stop': on(({ world }, copy) => stop(world, copy)),
  // Height
  'copy.setHeight': on((run, copy, step) => {
    setHeight(run.world, copy, num(run, step, 'height'), num(run, step, 'seconds'))
  }),
  'copy.changeHeight': on((run, copy, step) => {
    setHeight(run.world, copy, copy.height + num(run, step, 'by'))
  }),
  'copy.hop': on((run, copy, step) => {
    const before = copy.falling
    hop(run.world, copy, num(run, step, 'height'))
    return copy.falling !== before
  }),
  'copy.drop': on(({ world }, copy) => {
    const before = copy.falling
    drop(world, copy)
    return copy.falling !== before
  }),
  // Look
  'look.show': on((run, copy, step) => {
    const look = word(step, 'look')
    const again = word(step, 'start') === 'fromTheBeginning'
    if (lookShown(run, copy, look) && !again) return false
    showLook(run.world, copy, look, again)
    return lookShown(run, copy, look)
  }),
  'look.speed': on((run, copy, step) => {
    const before = copy.lookSpeed
    setLookSpeed(run.world, copy, num(run, step, 'speed'))
    return copy.lookSpeed !== before
  }),
  'copy.setProperty': on((run, copy, step) => {
    const to = arg(run, step, 'to')
    return put(run, copy, word(step, 'property') as CopyWrite, () => to)
  }),
  'copy.changeProperty': on((run, copy, step) => {
    const by = num(run, step, 'by')
    return put(run, copy, word(step, 'property') as CopyWrite, (now) => (now as number) + by)
  }),
  'copy.show': on(({ world }, copy) => !copy.visible && setVisible(world, copy, true)),
  'copy.hide': on(({ world }, copy) => copy.visible && setVisible(world, copy, false)),
  'copy.toFront': on((run, copy) => {
    run.must('tests', () => toFront(run.world, copy))
  }),
  'copy.toBack': on((run, copy) => {
    run.must('tests', () => toFront(run.world, copy, false))
  }),
  'text.set': on((run, copy, step) => {
    if (!thingOf(run.world, copy)?.text) return false
    setText(run.world, copy, text(run, step, 'text'))
    return true
  }),
  // Speech
  'speech.say': game((run, step) => say(run, step, '', [])),
  'speech.ask': game((run, step) => {
    const choices = ['choice1', 'choice2', 'choice3', 'choice4'].map((gap) =>
      step.args[gap] ? text(run, step, gap) : '',
    )
    if (choices.every((choice) => choice === '')) {
      report(run.world, 'noChoices', 'warning')
      return false
    }
    say(run, step, word(step, 'name'), choices)
    return true
  }),
  'speech.close': game(({ world: { speech } }) => {
    const talking = speech.open !== null || speech.queue.length > 0
    speech.queue = []
    // The box itself closes in phase 6. An answer already given stands.
    if (speech.open && speech.openFor >= 0) speech.openFor = CLOSED
    return talking
  }),
  // Values and timers
  'value.set': (run, step) => {
    const to = arg(run, step, 'to')
    return change(run, step, () => to)
  },
  'value.add': (run, step) => {
    const amount = num(run, step, 'amount')
    return change(run, step, (now) => (now as number) + amount)
  },
  'value.take': (run, step) => {
    const amount = num(run, step, 'amount')
    return change(run, step, (now) => (now as number) - amount)
  },
  'value.flip': (run, step) => change(run, step, (now) => now !== true),
  'timer.start': game((run, step) => startTimer(run.world, word(step, 'name'), num(run, step, 'seconds'))),
  'timer.stop': game(({ world }, step) => stopTimer(world, word(step, 'name'))),
  'copy.startTimer': on((run, copy, step) => {
    startTimer(copy, word(step, 'name'), num(run, step, 'seconds'))
  }),
  'copy.stopTimer': on((_, copy, step) => stopTimer(copy, word(step, 'name'))),
  // Traits
  'trait.on': on((run, copy, step) => switchTrait(run, copy, traitIn(step), true)),
  'trait.off': on((run, copy, step) => switchTrait(run, copy, traitIn(step), false)),
  'trait.set': on((run, copy, step) => {
    const [type, setting] = [traitIn(step), word(step, 'setting')]
    const before = traitOf(copy, type)?.settings[setting]
    setSetting(run.world, copy, type, setting, arg(run, step, 'to') as SettingData)
    return traitOf(copy, type)?.settings[setting] !== before
  }),
  // Sound
  // With no sound chosen yet it is silent, and the rest of the rule goes on.
  'sound.play': game((run, step) => {
    if (!step.raw.sound) return
    const volume = num(run, step, 'volume')
    run.must('effects', () => playSound(run.world, word(step, 'sound'), volume))
  }),
  'sound.stopAll': game(({ world }) => stopSounds(world)),
  'music.play': game(({ world }, step) => {
    if (step.raw.music) playMusic(world, word(step, 'music'))
  }),
  'music.stop': game(({ world }) => playMusic(world, null)),
  'music.setVolume': game((run, step) => setMusicVolume(run.world, num(run, step, 'volume'))),
  // Scene and game
  'scene.go': game(({ world }, step) => goToScene(world, word(step, 'scene'))),
  'scene.next': game(({ world }) => goToNextScene(world)),
  'scene.restart': game(({ world }) => restartScene(world)),
  'game.restart': game(({ world }) => restartGame(world)),
  'game.end': (run, step) =>
    endGame(run.world, word(step, 'result') as Ending, step.args.words ? text(run, step, 'words') : ''),
  'saved.forget': game(({ world }) => forgetSaved(world)),
  'camera.shake': game((run, step) =>
    shake(run.world, num(run, step, 'strength'), num(run, step, 'seconds')),
  ),
  'camera.zoom': game((run, step) =>
    zoomCamera(run.world, num(run, step, 'zoom'), num(run, step, 'seconds')),
  ),
  'effect.burst': (run, step) => {
    run.must('effects', () => burst(run.world, word(step, 'preset'), copyAt(run, step, 'at')))
    return true
  },
  'juice.play': () => true,
  // Traits' own actions. The rest only ask the trait: see below.
  'car.driveTowards': on((run, copy, step) => {
    const { x, y } = copyAt(run, step, 'target')
    if (!isOn(copy, 'car')) return false
    driveTo(run.world, copy, x, y, num(run, step, 'power'))
    return true
  }),
  'car.driveTo': on((run, copy, step) => {
    if (!isOn(copy, 'car')) return false
    driveTo(run.world, copy, num(run, step, 'x'), num(run, step, 'y'), num(run, step, 'power'))
    return true
  }),
}

/** 'platformWalker.jump', 'fades.restart': the trait does it in the next phase 2. */
function ofTrait(id: string): ActionDef | undefined {
  const [type = '', request = ''] = id.split('.')
  if (!isTraitType(type)) return undefined
  return on(({ world }, copy) => {
    askTrait(world, copy, type, request)
    return isOn(copy, type)
  })
}
export const ACTION_DEFS: Readonly<Record<string, ActionDef>> = Object.fromEntries(
  [...ACTION_BY_ID.keys()].flatMap((id) => {
    const def = OWN[id] ?? ofTrait(id)
    return def ? [[id, def]] : []
  }),
)
