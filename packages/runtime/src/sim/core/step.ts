// The step loop: spec 03 section 2.
import {
  indexProject,
  type ProjectDoc,
  type RuleId,
  type SceneId,
  type ValueData,
  type ValueDef,
} from '@knockabout/model'
import { toScreen } from '../../view/index.ts'
import { findContacts, fitShapes, partCars } from '../collision/index.ts'
import { advanceTimers, commitSpeech, refreshTexts, runRules, takeSpeechInput } from '../rules/index.ts'
import { finishMoving, moveCopies, moveHighlight, setIntentions, settleCopies } from '../traits/index.ts'
import { COPIES_ALIVE, newBudget, TEXT_LENGTH } from './budget.ts'
import { playMusic, raise, report } from './change.ts'
import { addCopy } from './create.ts'
import { isInView } from './geometry.ts'
import { controlBits, type InputFrame, newInputState, nextInput } from './input.ts'
import { toSteps } from './numbers.ts'
import { seedStreams } from './random.ts'
import { type CopyState, type Game, sceneOf, traitOf, type World } from './world.ts'

/** `unfinished` comes from validate(): the rules that may not run. */
export function newGame(project: ProjectDoc, unfinished: ReadonlySet<RuleId> = new Set()): Game {
  return { project, index: indexProject(project), controls: controlBits(project.controls), unfinished }
}
export type SavedValues = Record<string, ValueData>

const startsOf = (defs: readonly ValueDef[]) => Object.fromEntries(defs.map((def) => [def.id, def.start]))
/** A stored Value counts only if it is still marked saved, has the same type, and is one that a rule could set. */
function projectStarts(game: Game, saved: SavedValues): Record<string, ValueData> {
  const out = startsOf(game.project.values)
  for (const { id, start, saved: isSaved } of game.project.values) {
    const kept = Object.hasOwn(saved, id) ? saved[id] : undefined
    if (!isSaved || typeof kept !== typeof start) continue
    if (typeof kept === 'number') out[id] = Number.isFinite(kept) ? kept + 0 : start
    else if (kept !== undefined) out[id] = typeof kept === 'string' ? kept.slice(0, TEXT_LENGTH) : kept
  }
  return out
}

const nothingSaid = (nextBox: number): World['speech'] => ({
  queue: [],
  open: null,
  openFor: 0,
  highlight: 1,
  choice: 0,
  nextBox,
})
/** A run that is about to take its first step. */
export function newWorld(game: Game, start: { scene?: SceneId; seed: number; saved?: SavedValues }): World {
  const { project, index } = game
  const wanted = start.scene !== undefined && index.scenes.has(start.scene) ? start.scene : project.firstScene
  const streams = seedStreams(start.seed)
  return {
    game,
    step: -1,
    sceneStep: -1,
    scene: wanted,
    startScene: wanted,
    frozen: false,
    copies: [],
    nextSerial: 1,
    projectValues: projectStarts(game, start.saved ?? {}),
    sceneValues: {},
    timers: [],
    randomRules: streams.rules,
    randomTraits: streams.traits,
    randomVisuals: streams.visuals,
    input: newInputState(),
    taken: { controls: 0, pointer: false },
    highlight: null,
    camera: { x: 0, y: 0 },
    cameraBefore: { x: 0, y: 0 },
    cameraSnap: true,
    moments: [],
    contacts: { began: [], touching: [], ended: [] },
    hits: [],
    parted: [],
    pace: {},
    failures: {},
    speech: nothingSaid(1),
    // The scene is entered in phase 0 of the first step, like any other.
    request: { kind: 'go', scene: wanted },
    ended: null,
    music: { track: null, since: 0, volume: 100 },
    ghosts: [],
    running: null,
    budget: newBudget(),
    cues: [],
    juiceCues: [],
    diagnostics: [],
    trace: [],
    gone: [],
    tracing: { level: 'off', rules: [] },
    savedChanged: false,
  }
}

function enterScene(world: World, scene: SceneId): void {
  world.scene = scene
  world.sceneStep = -1
  world.copies = []
  world.timers = []
  world.highlight = null
  world.moments = []
  world.contacts = { began: [], touching: [], ended: [] }
  world.hits = []
  world.parted = []
  world.pace = {}
  world.failures = {}
  world.speech = nothingSaid(world.speech.nextBox)
  world.taken = { controls: 0, pointer: false }
  world.ghosts = []
  const doc = sceneOf(world)
  world.sceneValues = startsOf(doc.values)
  world.camera = toScreen(doc.view, doc.cameraStart, 0)
  for (const placed of doc.copies) {
    if (world.copies.length >= COPIES_ALIVE) {
      report(world, 'runaway.copies', 'error')
      break
    }
    addCopy(world, placed)
  }
  if (doc.music !== undefined) playMusic(world, doc.music)
  raise(world, 'scene.starts')
}

// ---- The phases that belong to sim/core

/** A scene change asked for in the step before, or the first scene. */
function changeScene(world: World): void {
  const { request } = world
  if (!request) return
  world.request = null
  if (world.game.latest) world.game = world.game.latest
  if (request.kind === 'restartGame') {
    for (const { id, start, saved } of world.game.project.values) {
      if (!saved) world.projectValues[id] = start
    }
  }
  const to = {
    go: request.kind === 'go' ? request.scene : '',
    restartScene: world.scene,
    restartGame: world.startScene,
  }
  enterScene(world, to[request.kind])
}
/** Saves how things were, and counts the step. */
function beginStep(world: World): void {
  // A scene change has closed the box, so a new scene is never frozen.
  world.frozen = world.speech.open?.waits === true
  if (!world.frozen) world.sceneStep++
  world.cameraBefore = { ...world.camera }
  const first = world.sceneStep === 0 && !world.frozen
  world.cameraSnap = first
  for (const copy of world.copies) {
    const { x, y, height, angle, size, opacity, fill, facing } = copy
    copy.before = { x, y, height, angle, size, opacity, fill, facing }
    copy.snap = first
    copy.shownFrom = null
    copy.turned = false
    copy.placed = false
    if (!world.frozen && world.sceneStep > 0) copy.age++
  }
}
function takeInput(world: World, input: InputFrame): void {
  world.input = nextInput(world.input, input)
}
/** What rules asked for has now been done. */
function endMovement(world: World): void {
  for (const copy of world.copies) {
    copy.steered = null
    if (copy.car) copy.car.drive = null
    for (const trait of copy.traits) trait.requests = []
  }
}
/** "Crab appears": placed Copies in the scene's first step, others in the step after they were made. */
function announceCopies(world: World): void {
  for (const copy of world.copies) {
    if (copy.age === (world.sceneStep === 0 ? 0 : 1) && (copy.placement === null) === world.sceneStep > 0) {
      raise(world, 'copy.appears', copy)
    }
  }
}
function forgetMoments(world: World): void {
  world.running = null
  world.moments = []
}
/** Removed Copies leave the list. Those with Fades on leave a picture. */
function dropRemoved(world: World): void {
  for (const copy of world.copies) if (copy.leaving !== null) copy.removed = true
  const gone = world.copies.filter((copy) => copy.removed)
  if (gone.length === 0) return
  world.copies = world.copies.filter((copy) => !copy.removed)
  for (const copy of gone) {
    const fades = traitOf(copy, 'fades')
    const seconds = fades?.on ? fades.settings.fadeOut : 0
    const total = toSteps(typeof seconds === 'number' ? seconds : 0)
    if (total > 0) world.ghosts.push({ copy, left: total, total })
  }
  if (gone.some((copy) => copy.serial === world.highlight)) world.highlight = null
  if (world.tracing.level !== 'off') world.gone = lastOnes(world, gone)
}
/** For the host: why the last of each Thing went. Nothing is said of those that went for different reasons at once. */
function lastOnes(world: World, dropped: readonly CopyState[]): World['gone'] {
  const out: World['gone'] = []
  for (const thing of new Set(dropped.map((copy) => copy.thing))) {
    if (world.copies.some((copy) => copy.thing === thing)) continue
    const all = dropped
      .filter((copy) => copy.thing === thing)
      .map((copy) => world.gone.find(({ serial }) => serial === copy.serial) ?? whyLeft(copy))
    const [first] = all
    const isSame = all.every(
      (each) => each?.why === first?.why && each?.rule === first?.rule && each?.seconds === first?.seconds,
    )
    if (first && isSame) out.push(first)
  }
  return out
}
/** Why a trait let it go. */
function whyLeft(copy: CopyState): World['gone'][0] | null {
  const { serial, thing, leaving } = copy
  const trait = leaving && traitOf(copy, leaving)
  if (!trait) return null
  const { settings, memory } = trait
  const seconds = leaving === 'fades' ? settings.after : settings.lifetime
  const isTime =
    leaving === 'fades' ||
    (typeof seconds === 'number' && seconds > 0 && (memory.life ?? 0) >= toSteps(seconds, 1))
  if (isTime) return typeof seconds === 'number' ? { serial, thing, why: 'time', seconds } : null
  return { serial, thing, why: memory.stuck === 1 ? 'solid' : 'outside' }
}
function fadeGhosts(world: World): void {
  for (const ghost of world.ghosts) ghost.left--
  world.ghosts = world.ghosts.filter((ghost) => ghost.left > 0)
}
function markOnScreen(world: World): void {
  for (const copy of world.copies) copy.onScreen = isInView(world, copy)
}

// ---- The order

/**
 * When a phase runs.
 * always:  every step
 * running: not while a speech box freezes the scene
 * moving:  as running, but not in a scene's first step either
 */
export type PhaseWhen = 'always' | 'running' | 'moving'
export interface Phase {
  number: 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7
  name: string
  when: PhaseWhen
  run: (world: World, input: InputFrame) => void
}
/** Spec 03 section 2, exactly. Only the owner of sim/core changes this list. */
export function standardPhases(): Phase[] {
  // Names are written out, because a minifier may rename functions.
  const row = (number: Phase['number'], when: PhaseWhen, name: string, run: Phase['run']): Phase => ({
    number,
    name,
    when,
    run,
  })
  return [
    row(0, 'always', 'changeScene', changeScene),
    row(0, 'always', 'beginStep', beginStep),
    row(0, 'moving', 'advanceTimers', advanceTimers),
    row(1, 'always', 'takeInput', takeInput),
    row(1, 'always', 'takeSpeechInput', takeSpeechInput),
    row(1, 'running', 'moveHighlight', moveHighlight),
    row(2, 'moving', 'setIntentions', setIntentions),
    row(3, 'moving', 'fitShapes', fitShapes),
    row(3, 'moving', 'moveCopies', moveCopies),
    row(3, 'moving', 'partCars', partCars),
    row(3, 'moving', 'settleCopies', settleCopies),
    row(3, 'moving', 'endMovement', endMovement),
    row(4, 'running', 'findContacts', findContacts),
    row(5, 'running', 'announceCopies', announceCopies),
    row(5, 'running', 'runRules', runRules),
    row(5, 'running', 'forgetMoments', forgetMoments),
    row(6, 'always', 'dropRemoved', dropRemoved),
    row(6, 'always', 'commitSpeech', commitSpeech),
    row(7, 'running', 'finishMoving', finishMoving),
    row(7, 'running', 'fadeGhosts', fadeGhosts),
    row(7, 'running', 'refreshTexts', refreshTexts),
    row(7, 'always', 'markOnScreen', markOnScreen),
  ]
}

/** Runs one step of 1/60 s. */
export function stepWorld(world: World, input: InputFrame, phases: readonly Phase[]): void {
  world.budget = newBudget()
  world.cues = []
  world.juiceCues = []
  world.diagnostics = []
  world.trace = []
  if (world.gone.length > 0) world.gone = []
  world.savedChanged = false
  world.running = null
  world.step++
  for (const phase of phases) {
    if (phase.when !== 'always' && world.frozen) continue
    if (phase.when === 'moving' && world.sceneStep === 0) continue
    phase.run(world, input)
  }
}
