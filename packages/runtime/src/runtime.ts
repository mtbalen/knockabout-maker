import { type ProjectDoc, type RuleId, usableControls, validate } from '@knockabout/model'
import type {
  AssetSource,
  PlayerPreferences,
  ReplaceReport,
  Runtime,
  RuntimeEvent,
  RuntimeEvents,
  RuntimeOptions,
  RuntimeState,
  SpeechContent,
  StartOptions,
  TraceStep,
} from './api.ts'
import { endOf, inspectWorld, pickInWorld, speechOf } from './inspect.ts'
import { takesPress } from './pointer-uses.ts'
import { type AudioOutput, createAudio } from './presenter/audio/index.ts'
import {
  type Clock,
  controlsCover,
  createClock,
  createInput,
  type InputDevice,
  keyNames,
  showsHighlight,
} from './presenter/input/index.ts'
import { createGamePicture, type GamePicture } from './presenter/render/index.ts'
import { newBudget } from './sim/core/budget.ts'
import { moveTo, setHeight } from './sim/core/change.ts'
import { hashData, hashWorld } from './sim/core/hash.ts'
import { type InputFrame, noInput, type SpeechReply, tidyFrame } from './sim/core/input.ts'
import { needsSceneRestart, replaceGame } from './sim/core/replace.ts'
import {
  addFrame,
  cutLog,
  framesOf,
  HASH_EVERY,
  type InputLog,
  newLog,
  type ReplayFrames,
  toReplay,
} from './sim/core/replay.ts'
import { type Road, roadAfter, roadFrom, roadOfLog, roadsOfReplay } from './sim/core/road.ts'
import { type StateSnapshot, takeSnapshot, worldFrom } from './sim/core/snapshot.ts'
import {
  newGame,
  newWorld,
  type Phase,
  type SavedValues,
  standardPhases,
  stepWorld,
} from './sim/core/step.ts'
import { findCopy, type Game, type TraceRequest, type World } from './sim/core/world.ts'

/** Replays are promised only within one of these. Change it with any change to what a step does. */
export const RUNTIME_VERSION = '0.6.0'
const TRACE_STEPS = 600

const DEFAULTS: PlayerPreferences = {
  reducedMotion: 'device',
  volume: { master: 100, music: 100, effects: 100 },
  keys: {},
  swapGamepads: false,
}
/** Tests put their own in place of these. */
export const DEVICES = { createGamePicture, createInput, createAudio, createClock }

interface Presenter {
  picture: GamePicture
  input: InputDevice
  audio: AudioOutput
  clock: Clock
}
interface Run {
  /** How the present state came about, as one number: road.ts. */
  road: Road
  start: { scene?: string; seed: number; saved: SavedValues }
  world: World
  /** The document that snapshots belong to. After a live edit it also names the old scene still being played. */
  document: string
  log: InputLog | null
  replay: { frames: ReplayFrames; hashes: string[]; roadAt: (step: number) => Road | null } | null
}

/** `phases` and `devices` are for tests, which put their own in place of the stand-ins. */
export function makeRuntime(
  options: RuntimeOptions,
  phases: readonly Phase[] = standardPhases(),
  devices: typeof DEVICES = DEVICES,
): Runtime {
  let state: RuntimeState = 'empty'
  let game: Game | null = null
  let gameHash = ''
  let source: AssetSource | null = null
  let run: Run | null = null
  let edit: { game: Game; hash: string } | null = null
  let recording = false
  let finished: InputLog | null = null
  let finishedHash = ''
  let tracing: TraceRequest = { level: 'off', rules: [] }
  let traced: TraceStep[] = []
  let reply: SpeechReply | null = null
  let preferences = DEFAULTS
  /** No step has been played since resume(). */
  let resumed = false
  /** The host has been told of an end, and not yet that it is over. */
  let toldEnd = false
  const handlers = new Map<RuntimeEvent, Set<(e: never) => void>>()

  const emit = <E extends RuntimeEvent>(event: E, e: RuntimeEvents[E]) => {
    for (const handler of [...(handlers.get(event) ?? [])]) (handler as (e: RuntimeEvents[E]) => void)(e)
  }
  const enter = (next: RuntimeState) => {
    if (state === next) return
    state = next
    emit('state', { state })
  }
  const running = (): Run => {
    if (!run) throw new Error('Nothing is running. Call start() first.')
    return run
  }
  const onlyPaused = (what: string) => {
    if (state !== 'paused') throw new Error(`${what} is allowed only while paused.`)
  }

  // Once a second while running. Times are averages.
  const work = { since: 0, steps: { count: 0, ms: 0 }, draws: { count: 0, ms: 0 } }
  const resetStats = () => {
    work.since = performance.now()
    for (const part of [work.steps, work.draws]) Object.assign(part, { count: 0, ms: 0 })
  }
  /** Of our own script since the last picture, in ms. */
  let spent = 0
  const timed = (part: 'steps' | 'draws', task: () => void) => {
    const from = performance.now()
    task()
    const took = performance.now() - from
    work[part].count++
    work[part].ms += took
    spent += took
  }
  const tellStats = () => {
    const passed = performance.now() - work.since
    if (passed < 1000) return
    const { steps, draws } = work
    const stats = {
      stepMs: steps.count === 0 ? 0 : steps.ms / steps.count,
      drawMs: draws.ms / draws.count,
      framesPerSecond: (draws.count * 1000) / passed,
    }
    resetStats()
    emit('stats', stats)
  }

  const presenter = ((): Presenter | null => {
    if (options.headless || !options.canvas) return null
    const picture = devices.createGamePicture(options.canvas)
    const input = devices.createInput(
      options.canvas,
      (point) => picture.toView(point),
      (point) => picture.speechAt(point),
      {
        takesPress: (at) => state === 'running' && run !== null && takesPress(run.world, at),
        hasHighlight: () => run !== null && run.world.highlight !== null,
        isHeld: () => run?.world.frozen === true && run.world.speech.open !== null,
      },
    )
    const audio = devices.createAudio()
    audio.onBlocked((blocked) => emit('soundBlocked', { blocked }))
    const clock = devices.createClock({
      step: () => {
        if (state === 'running') timed('steps', playStep)
      },
      draw: (alpha) => {
        const world = run?.world
        if (!world) return
        // After the end nothing is on its way to anywhere.
        const before = state === 'running' ? spent : undefined
        spent = 0
        timed('draws', () => show(world, world.ended ? 1 : alpha, before))
        tellStats()
      },
      hidden: () => {
        input.release()
        runtime.pause()
      },
    })
    return { picture, input, audio, clock }
  })()

  const show = (world: World, alpha: number, work?: number) =>
    presenter?.picture.draw(world, alpha, {
      highlight: showsHighlight(presenter.input),
      covered: controlsCover(presenter.input),
      names: keyNames(presenter.input),
      work,
    })
  /** In words for a page around the game: there a key has a name, and no picture. */
  const said = (text: string) => (presenter ? keyNames(presenter.input)(text, true) : text)
  const saidSpeech = (speech: SpeechContent | null) =>
    speech && { ...speech, text: said(speech.text), choices: speech.choices.map(said) }
  /** A step driven by the clock. A fault in the engine stops the game, not the page. */
  const playStep = () => {
    const world = run?.world
    if (world?.ended) {
      presenter?.picture.rest(world)
      presenter?.audio.rest(world)
      return
    }
    try {
      oneStep(null)
    } catch (fault) {
      runtime.pause()
      console.error(fault)
      const step = run?.world.step ?? 0
      emit('diagnostic', { code: 'engineFault', severity: 'error', rule: null, copy: null, step, count: 1 })
    }
  }
  const closeLog = () => {
    if (!run?.log) return
    finished = run.log
    finishedHash = hashWorld(run.world)
    run.log = null
  }
  /** Gives a changed document to the picture, the controls and the sounds. New ones arrive when they are decoded. */
  const present = (project: ProjectDoc) => {
    if (!presenter || !source) return
    presenter.input.setProject(project)
    if (run) presenter.input.setScene(run.world.scene)
    for (const device of [presenter.picture, presenter.audio]) {
      device.load(project, source).catch((fault: unknown) => {
        console.error(fault)
        const step = run?.world.step ?? 0
        emit('diagnostic', {
          code: 'assetsFailed',
          severity: 'error',
          rule: null,
          copy: null,
          step,
          count: 1,
        })
      })
    }
  }
  const applyEdit = (now: Run, quiet: boolean) => {
    if (!edit) return
    closeLog()
    now.replay = null
    const { game: next, hash } = edit
    edit = null
    now.road = roadAfter(now.road, ['edit', hash])
    replaceGame(now.world, next)
    game = next
    gameHash = hash
    const { scene, game: mixed } = now.world
    const kept = mixed.latest && mixed.index.scenes.get(scene)
    now.document = kept
      ? hashData([hash, kept.view, kept.width, kept.height, kept.layers, kept.copies])
      : hash
    present(next.project)
    if (!quiet) emit('edited', { step: now.world.step + 1 })
  }

  /** Quiet: with this input whatever a replay says, and without telling or playing anything. */
  const oneStep = (given: InputFrame | null, quiet = false) => {
    const now = running()
    if (now.world.ended) return
    applyEdit(now, quiet)
    const { world } = now
    const next = world.step + 1
    const replayed = now.replay !== null && !quiet
    let frame =
      now.replay && !quiet ? now.replay.frames.at(next) : (given ?? presenter?.input.read() ?? noInput())
    if (!frame) {
      now.replay = null // It has ended, and the player takes over.
      frame = noInput()
    }
    if (!quiet) {
      if (reply) frame = { ...frame, reply }
      reply = null
    }
    frame = tidyFrame(frame)
    const box = JSON.stringify(speechOf(world))
    const wasMixed = world.game.latest !== undefined
    // Logged first, and hashed even if it throws: then a replay meets a fault in the engine at the same step.
    now.road = roadAfter(now.road, frame)
    if (now.log) addFrame(now.log, frame, now.road)
    if (quiet && now.replay?.roadAt(next) !== now.road) now.replay = null
    try {
      stepWorld(world, frame, phases)
    } finally {
      if ((now.log || now.replay) && (next + 1) % HASH_EVERY === 0) checkHash(now, next)
    }
    if (tracing.level !== 'off') {
      traced.push({
        ...{ step: next, scene: world.scene, rules: world.trace },
        ...(world.gone.length > 0 ? { gone: world.gone.map(({ serial, ...each }) => each) } : {}),
        ...(world.sceneStep === 0 ? { anew: true as const } : {}),
      })
      if (traced.length > TRACE_STEPS) traced.shift()
    }
    if (wasMixed && !world.game.latest) {
      now.document = gameHash // The scene was entered again, so the edit now shows in full.
      if (!quiet) emit('edited', { step: next })
    }
    if (quiet) return
    tell(world, box)
    const first = resumed
    resumed = false
    if (world.ended) {
      presenter?.input.release()
      toldEnd = true
      const end = endOf(world)
      emit('ended', end && { ...end, words: said(end.words) })
    } else if (!replayed && !first && pressesPause(world)) emit('pausePressed', { step: next })
    // Last, so that a snapshot taken by the handler is of a finished step. The copy is the handler's to keep.
    if (handlers.get('stepped')?.size) emit('stepped', { step: next, input: tidyFrame(frame) })
  }
  const pressesPause = ({ game: { project, controls }, input }: World) =>
    usableControls(project.controls).some(
      ({ id, role }) => role === 'pause' && (input.pressed & (controls.get(id) ?? 0)) !== 0,
    )
  const checkHash = ({ log, replay, world }: Run, step: number) => {
    const hash = hashWorld(world)
    log?.hashes.push(hash)
    const wanted = replay?.hashes[Math.floor(step / HASH_EVERY)]
    if (wanted === undefined || wanted === hash) return
    world.diagnostics.push({
      code: 'replayDiffers',
      severity: 'error',
      rule: null,
      copy: null,
      step,
      count: 1,
    })
  }
  const tell = (world: World, boxBefore: string) => {
    // The first step of a scene, which a restart takes again.
    if (world.sceneStep === 0 && !world.frozen) {
      emit('sceneChanged', { scene: world.scene, step: world.step })
      presenter?.input.setScene(world.scene)
    }
    for (const diagnostic of world.diagnostics) {
      emit('diagnostic', diagnostic)
      const { code, rule, step } = diagnostic
      if (code.startsWith('runaway.')) emit('runaway', { rule, code, step })
    }
    const speech = speechOf(world)
    if (JSON.stringify(speech) !== boxBefore) emit('speech', saidSpeech(speech))
    if (world.savedChanged) emit('savedValuesChanged', savedOf(world))
    presenter?.picture.play(world)
    presenter?.audio.play(world)
  }
  const endIsOver = () => {
    if (!toldEnd) return
    toldEnd = false
    emit('ended', null)
  }
  const savedOf = (world: World): SavedValues =>
    Object.fromEntries(
      world.game.project.values
        .filter((v) => v.saved)
        .map(({ id, start }) => [id, world.projectValues[id] ?? start]),
    )

  const begin = (
    start: Run['start'],
    replay: Pick<NonNullable<Run['replay']>, 'frames' | 'hashes'> | null,
    paused: boolean,
  ) => {
    if (!game) throw new Error('Nothing is loaded. Call load() first.')
    const edited = edit
    if (edited) {
      game = edited.game
      gameHash = edited.hash
      edit = null
    }
    if (run?.log) closeLog()
    const world = newWorld(game, start)
    world.tracing = tracing
    const { seed, saved } = start
    const about = { runtime: RUNTIME_VERSION, project: gameHash, seed, scene: world.scene, saved }
    if (recording) finished = null
    const road = roadFrom(about)
    run = {
      road,
      start,
      world,
      document: gameHash,
      log: recording ? newLog(about, road) : null,
      replay: replay && { ...replay, roadAt: roadsOfReplay(road, replay.frames) },
    }
    recording = false
    traced = []
    reply = null
    presenter?.audio.stop()
    presenter?.input.release()
    if (edited) present(edited.game.project)
    endIsOver()
    enter('paused')
    if (!paused) runtime.resume()
  }

  const runtime: Runtime = {
    async load(project, assets: AssetSource, { scene } = {}) {
      if (state === 'destroyed') throw new Error('This runtime has been destroyed.')
      const checked = validate(project)
      if (!checked.ok) return { ok: false, findings: checked.findings, missingAssets: [] }
      runtime.stop()
      game = newGame(checked.project, checked.unfinished)
      gameHash = hashData(checked.project)
      edit = null
      source = assets
      presenter?.input.setProject(checked.project)
      const missing = presenter
        ? await Promise.all([
            presenter.picture.load(checked.project, assets, scene),
            presenter.audio.load(checked.project, assets),
          ])
        : []
      enter('loaded')
      return { ok: true, findings: checked.findings, missingAssets: missing.flat() }
    },
    start({ sceneId, seed, saved = {}, replay, paused = false }: StartOptions = {}) {
      if (replay) {
        const now = edit?.hash ?? gameHash
        if (replay.format !== 1 || replay.runtime !== RUNTIME_VERSION || replay.project !== now) {
          throw new Error('This replay belongs to another project or version.')
        }
        const { scene, seed: its, saved: kept, hashes } = replay
        begin({ scene, seed: its, saved: kept }, { frames: framesOf(replay), hashes }, paused)
        return
      }
      begin(
        { ...(sceneId ? { scene: sceneId } : {}), seed: seed ?? newSeed(), saved: { ...saved } },
        null,
        paused,
      )
    },
    pause() {
      if (state !== 'running') return
      presenter?.clock.stop()
      presenter?.audio.pause()
      enter('paused')
    },
    resume() {
      if (state !== 'paused' || !presenter) return
      presenter.audio.resume()
      resumed = true
      resetStats()
      presenter.clock.start()
      enter('running')
    },
    restart({ newSeed: fresh = false } = {}) {
      const { start } = running()
      const paused = state === 'paused'
      runtime.pause()
      begin(fresh ? { ...start, seed: newSeed() } : start, null, paused)
    },
    stop() {
      if (!run) return
      runtime.pause()
      closeLog()
      run = null
      traced = []
      presenter?.audio.stop()
      endIsOver()
      enter('loaded')
    },
    step(count = 1, input) {
      onlyPaused('step()')
      const first = input ? tidyFrame(input) : null
      for (let i = 0; i < count; i++) oneStep(first && i > 0 ? { ...first, pressed: 0, reply: null } : first)
      if (run) show(run.world, 1)
    },
    catchUp(inputs) {
      onlyPaused('catchUp()')
      const now = running()
      for (const input of inputs) oneStep(tidyFrame(input), true)
      presenter?.input.setScene(now.world.scene)
      show(now.world, 1)
    },
    inspect(query) {
      const seen = inspectWorld(running().world, query)
      return { ...seen, speech: saidSpeech(seen.speech) }
    },
    pick: (point) => pickInWorld(running().world, point),
    trace({ level, ruleIds = [] }: { level: TraceRequest['level']; ruleIds?: RuleId[] }) {
      tracing = { level, rules: [...ruleIds] }
      if (run) run.world.tracing = tracing
    },
    readTrace: (fromStep) => traced.filter((entry) => entry.step >= fromStep),
    placeCopy(serial, at, height) {
      const now = running()
      const copy = findCopy(now.world, serial)
      if (!copy) return
      closeLog()
      now.replay = null
      now.road = roadAfter(now.road, ['move', serial, at.x, at.y, height ?? null])
      moveTo(now.world, copy, at.x, at.y)
      if (height !== undefined) setHeight(now.world, copy, height)
      emit('edited', { step: now.world.step + 1 })
    },
    hash: () => hashWorld(running().world),
    snapshot() {
      const { world, document, road } = running()
      return takeSnapshot(world, document, road)
    },
    restore(snapshot: StateSnapshot) {
      onlyPaused('restore()')
      const now = running()
      if (snapshot.project !== now.document) throw new Error('This snapshot belongs to another document.')
      const { step, road } = snapshot
      // The recording leads back to where it has been, and nowhere else.
      if (now.log && roadOfLog(now.log, step) === road) cutLog(now.log, step + 1)
      else closeLog()
      if (now.replay?.roadAt(step) !== road) now.replay = null
      now.road = road
      const { game: same } = now.world
      const empty = { budget: newBudget(), cues: [], juiceCues: [], diagnostics: [], trace: [], gone: [] }
      const blank: World = { ...now.world, ...empty, running: null, savedChanged: false }
      now.world = worldFrom(snapshot, same, blank)
      traced = traced.filter((entry) => entry.step <= snapshot.step)
      reply = null
      presenter?.input.setScene(now.world.scene)
      presenter?.audio.resumeAt(now.world)
      show(now.world, 1)
    },
    replaceProject(next: ProjectDoc): ReplaceReport {
      const checked = validate(next)
      if (!checked.ok) return { ok: false, findings: checked.findings, needsSceneRestart: false }
      const fresh = { game: newGame(checked.project, checked.unfinished), hash: hashData(checked.project) }
      const { findings } = checked
      if (!run) {
        game = fresh.game
        gameHash = fresh.hash
        edit = null
        present(checked.project)
        return { ok: true, findings, needsSceneRestart: false }
      }
      edit = fresh
      const { game: now, scene } = run.world
      return { ok: true, findings, needsSceneRestart: needsSceneRestart(now, fresh.game, scene) }
    },
    startRecording() {
      recording = true
    },
    stopRecording() {
      closeLog()
      recording = false
      if (!finished) throw new Error('Nothing was recorded.')
      return toReplay(finished, finishedHash)
    },
    setPreferences(next) {
      preferences = { ...preferences, ...next }
      presenter?.picture.setPreferences(preferences)
      presenter?.input.setPreferences(preferences)
      presenter?.audio.setPreferences(preferences)
    },
    on(event, handler) {
      const set = handlers.get(event) ?? new Set()
      handlers.set(event, set)
      set.add(handler as (e: never) => void)
      return () => {
        set.delete(handler as (e: never) => void)
      }
    },
    replySpeech(box, answer) {
      reply = { box, reply: answer }
    },
    destroy() {
      if (state === 'destroyed') return
      runtime.stop()
      presenter?.picture.destroy()
      presenter?.input.destroy()
      presenter?.audio.destroy()
      enter('destroyed')
      handlers.clear()
    },
  }
  return runtime
}

const newSeed = (): number => crypto.getRandomValues(new Uint32Array(1))[0] as number
