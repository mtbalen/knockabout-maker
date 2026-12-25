import { encodeCells, type ProjectDoc } from '@knockabout/model'
import * as fc from 'fast-check'
import { describe, expect, it, vi } from 'vitest'
import { corePhases, exercisePhases } from '../../../tests/replays/exerciser.ts'
import { madeUpInput, noAssets, open, SCENARIOS } from '../../../tests/replays/scenarios.ts'
import { beach, rule, when } from '../../model/src/testing.ts'
import {
  controlsUsed,
  createRuntime,
  decodeReplay,
  encodeReplay,
  pictureMemory,
  type Runtime,
} from './index.ts'
import type { ClockHandlers } from './presenter/input/index.ts'
import { makeRuntime } from './runtime.ts'
import { addCopy } from './sim/core/create.ts'
import { firstDifference, hashWorld } from './sim/core/hash.ts'
import {
  addJuice,
  askTrait,
  BUDGETS,
  bodyOf,
  chance,
  createCopy,
  direction,
  drawItemOf,
  driveTo,
  drop,
  endRule,
  findCopy,
  goToScene,
  hop,
  isHeld,
  launch,
  living,
  moveTo,
  playMusic,
  playSound,
  raise,
  removeAtEnd,
  removeCopy,
  restartGame,
  restartScene,
  sendHome,
  setHeight,
  setProperty,
  setSetting,
  setTrait,
  setValue,
  showLook,
  spend,
  startRule,
  stop,
  toFront,
  turnTo,
  viewOf,
  type World,
} from './sim/core/index.ts'
import { type InputFrame, noInput, tidyFrame } from './sim/core/input.ts'
import { nextFraction, type Stream } from './sim/core/random.ts'
import { replaceGame } from './sim/core/replace.ts'
import { takeSnapshot, worldFrom } from './sim/core/snapshot.ts'
import {
  newGame,
  newWorld,
  type Phase,
  type PhaseWhen,
  type SavedValues,
  standardPhases,
  stepWorld,
} from './sim/core/step.ts'
import { COPY_FIELDS, TRAIT_FIELDS, WORLD_FIELDS } from './sim/core/world.ts'
import { drawOrder } from './view/index.ts'

type Run = Phase['run']
/** The real order. The builders' phases do nothing, except those given. */
const withPhases = (mine: Record<string, Run>) => (): Phase[] => {
  const all = corePhases()
  for (const name of Object.keys(mine)) if (!all.some((phase) => phase.name === name)) throw new Error(name)
  return all.map((phase) => ({ ...phase, run: mine[phase.name] ?? phase.run }))
}
const withRules = (run: Run) => withPhases({ runRules: run })
const yard = SCENARIOS.find(({ name }) => name === 'isometric yard, exercised')?.project as ProjectDoc
const started = async (project: ProjectDoc, phases = corePhases, seed = 1): Promise<Runtime> => {
  const runtime = await open(project, phases)
  runtime.start({ seed })
  return runtime
}
/** Opens a box in one step's phase 6 and closes it in a later one. */
const talk =
  (openAt: number, closeAt: number): Run =>
  (world) => {
    const line = { box: 1, speaker: 1, thing: 't_crab', text: 'Hm.', name: '', choices: [], waits: true }
    if (world.step === openAt) world.speech.open = line
    if (world.step === closeAt) {
      world.speech.open = null
      raise(world, 'speech.finishes')
    }
  }

describe('the order of a step', () => {
  const table: [number, PhaseWhen, string][] = [
    [0, 'always', 'changeScene'],
    [0, 'always', 'beginStep'],
    [0, 'moving', 'advanceTimers'],
    [1, 'always', 'takeInput'],
    [1, 'always', 'takeSpeechInput'],
    [1, 'running', 'moveHighlight'],
    [2, 'moving', 'setIntentions'],
    [3, 'moving', 'fitShapes'],
    [3, 'moving', 'moveCopies'],
    [3, 'moving', 'partCars'],
    [3, 'moving', 'settleCopies'],
    [3, 'moving', 'endMovement'],
    [4, 'running', 'findContacts'],
    [5, 'running', 'announceCopies'],
    [5, 'running', 'runRules'],
    [5, 'running', 'forgetMoments'],
    [6, 'always', 'dropRemoved'],
    [6, 'always', 'commitSpeech'],
    [7, 'running', 'finishMoving'],
    [7, 'running', 'fadeGhosts'],
    [7, 'running', 'refreshTexts'],
    [7, 'always', 'markOnScreen'],
  ]
  it('is the one in spec 03', () => {
    expect(standardPhases().map(({ number, when, name }) => [number, when, name])).toEqual(table)
  })
  it('leaves out movement in a first step, and more while a speech box holds the scene', async () => {
    const ran: string[][] = []
    const spying = () =>
      withPhases({ commitSpeech: talk(1, 3) })().map((phase) => ({
        ...phase,
        run: (world: World, input: Parameters<Run>[1]) => {
          ran[world.step] = [...(ran[world.step] ?? []), phase.name]
          phase.run(world, input)
        },
      }))
    const runtime = await started(beach(), spying)
    runtime.step(5)
    const names = (...when: PhaseWhen[]) => table.filter((row) => when.includes(row[1])).map((row) => row[2])
    expect(ran[0]).toEqual(names('always', 'running'))
    expect(ran[1]).toEqual(names('always', 'running', 'moving'))
    expect(ran[2]).toEqual(names('always'))
    expect(ran[3]).toEqual(names('always'))
    expect(ran[4]).toEqual(names('always', 'running', 'moving'))
  })
  it('keeps moments until the rules of an unfrozen step have seen them', async () => {
    const seen: string[][] = []
    const phases = withPhases({
      commitSpeech: talk(1, 3),
      runRules: (world) => {
        seen[world.step] = world.moments.map((moment) => moment.id).filter((id) => id !== 'copy.appears')
      },
    })
    const runtime = await started(beach(), phases)
    runtime.step(6)
    expect(seen).toEqual([['scene.starts'], [], undefined, undefined, ['speech.finishes'], []])
  })
  it('counts scene time without the frozen steps', async () => {
    const runtime = await started(beach(), withPhases({ commitSpeech: talk(1, 3) }))
    runtime.step(6)
    expect(runtime.inspect()).toMatchObject({ step: 5, frozen: false, sceneTime: 3 / 60 })
  })
})

describe('Copies', () => {
  it('appear when placed, or one step after they are made; removed ones leave in phase 6', async () => {
    const appeared: number[][] = []
    const counts: number[] = []
    const phases = withRules((world) => {
      appeared.push(world.moments.filter((m) => m.id === 'copy.appears').map((m) => m.copy ?? 0))
      if (world.step === 1) {
        createCopy(world, 't_crab', 'l_main', { x: 1, y: 2, height: 3 })
        removeCopy(world, world.copies[0] as World['copies'][number])
        counts.push(living(world).length, world.copies.length)
      }
    })
    const runtime = await started(beach(), phases)
    runtime.step(4)
    expect(appeared).toEqual([[1, 2, 3, 4, 5, 6], [], [7], []])
    expect(counts).toEqual([6, 7])
    expect(runtime.inspect().copies.map((copy) => copy.serial)).toEqual([2, 3, 4, 5, 6, 7])
    expect(runtime.inspect({ copies: [7] }).copies).toMatchObject([
      { x: 1, y: 2, height: 3, placement: null },
    ])
  })
  it('get their Values from the definition, the Thing and the placement', async () => {
    const project = beach()
    project.groups[0]?.values.push({ id: 'v_team', name: 'Team', type: 'number', start: 1 })
    Object.assign(project.things[1] as object, { groupValues: { v_team: 2 } })
    Object.assign(project.scenes[0]?.copies[2] as object, { values: { v_health: 9, v_points: 'wrong' } })
    const runtime = await started(project)
    runtime.step()
    expect(runtime.inspect({ things: ['t_crab', 't_gull'] }).copies.map((copy) => copy.values)).toEqual([
      { v_health: 3, v_points: 5, v_team: 2 },
      { v_health: 9, v_points: 5, v_team: 2 },
      { v_team: 1 },
    ])
  })
  it('stop at 1,000 made in a step, and the rule goes on', async () => {
    let made = 0
    const phases = withRules((world) => {
      if (world.step > 0) return
      for (let i = 0; i < 1500; i++) {
        if (createCopy(world, 't_crab', 'l_main', { x: 0, y: 0, height: 0 })) made++
      }
    })
    const runtime = await started(beach(), phases)
    const runaway: unknown[] = []
    runtime.on('runaway', (e) => runaway.push(e))
    runtime.step()
    expect(made).toBe(1000)
    expect(runtime.inspect().copies).toHaveLength(1006)
    expect(runaway).toEqual([{ rule: null, code: 'runaway.copies', step: 0 }])
  })
  it('have one mover on, and none that rests in this view', async () => {
    const project = structuredClone(yard)
    const thing = project.things[0] as ProjectDoc['things'][number]
    thing.traits = [
      { type: 'platformWalker', on: true, settings: {} },
      { type: 'topDownMover', on: false, settings: { topSpeed: 99 } },
      { type: 'chaser', on: false, settings: {} },
    ]
    const phases = withRules((world) => {
      const copy = world.copies.find((c) => c.thing === thing.id)
      if (!copy) throw new Error('no copy')
      if (world.step === 1) setTrait(world, copy, 'chaser', true)
      if (world.step === 2) setTrait(world, copy, 'platformWalker', true) // It rests, so nothing happens.
      if (world.step === 3) {
        setSetting(world, copy, 'chaser', 'speed', 1e9)
        setSetting(world, copy, 'chaser', 'mode', 'sideways')
      }
      states.push(copy.traits.map((trait) => trait.on))
      settings = copy.traits[2]?.settings ?? {}
    })
    const states: boolean[][] = []
    let settings: Record<string, unknown> = {}
    const runtime = await started(project, phases)
    const said: string[] = []
    runtime.on('diagnostic', ({ code }) => said.push(code))
    runtime.step(4)
    expect(states).toEqual([
      [false, true, false],
      [false, false, true],
      [false, false, true],
      [false, false, true],
    ])
    expect(settings).toMatchObject({ mode: 'towards' })
    expect(settings.speed).toBeLessThan(1e9)
    expect(said).toEqual(['badSetting'])
  })
  it('launch exactly, and ignore writes once removed', async () => {
    const runtime = await started(
      beach(),
      withRules((world) => {
        const [a, b] = world.copies as [World['copies'][number], World['copies'][number]]
        if (world.step > 0) return
        launch(world, a, 90, 300)
        removeCopy(world, b)
        moveTo(world, b, 0, 0)
        gone = b.x
      }),
    )
    let gone = 0
    runtime.step()
    expect(runtime.inspect({ copies: [1] }).copies).toMatchObject([
      { vx: 0, vy: 300, direction: 90, facing: 90 },
    ])
    expect(gone).toBe(40)
  })
})

describe('scenes', () => {
  const two = () => {
    const project = beach()
    project.values.push({ id: 'v_best', name: 'Best', type: 'number', start: 0, saved: true })
    const [scene] = structuredClone(project.scenes)
    if (!scene) throw new Error('no scene')
    Object.assign(scene, {
      id: 's_two',
      copies: [],
      values: [],
      layers: [{ ...scene.layers[0], id: 'l_two' }],
    })
    project.scenes.push(scene)
    return project
  }
  it('change after the step, and "restart the game" goes back to where the run began', async () => {
    const visited: [number, string, number][] = []
    const phases = withRules((world) => {
      if (world.sceneStep === 0) visited.push([world.step, world.scene, world.nextSerial])
      if (world.step === 0) {
        setValue(world, 'v_score', 7)
        setValue(world, 'v_best', 7)
      }
      if (world.step === 2) {
        goToScene(world, 's_gone')
        goToScene(world, 's_beach')
        goToScene(world, 's_two')
      }
      if (world.step === 4) restartScene(world)
      if (world.step === 6) restartGame(world)
    })
    const runtime = await open(two(), phases)
    const saved: unknown[] = []
    const scenes: unknown[] = []
    runtime.on('savedValuesChanged', (e) => saved.push(e))
    runtime.on('sceneChanged', (e) => scenes.push(e))
    runtime.start({ seed: 1, saved: { v_best: 'wrong type', v_score: 5 } })
    runtime.step(7)
    expect(runtime.inspect()).toMatchObject({ scene: 's_two', projectValues: { v_score: 7, v_best: 7 } })
    runtime.step()
    expect(visited).toEqual([
      [0, 's_beach', 7],
      [3, 's_two', 7],
      [5, 's_two', 7],
      [7, 's_beach', 13],
    ])
    expect(scenes).toHaveLength(4)
    expect(runtime.inspect().projectValues).toEqual({ v_score: 0, v_open: false, v_best: 7 })
    expect(saved).toEqual([{ v_best: 7 }])
  })
})

describe('budgets in a run', () => {
  it('stop one rule at half and leave the rest to others', async () => {
    const passes: number[] = []
    const phases = withRules((world) => {
      for (const rule of ['r_a', 'r_b', 'r_c']) {
        startRule(world, rule)
        let n = 0
        while (spend(world, 'loops')) n++
        passes.push(n)
      }
    })
    const runtime = await started(beach(), phases)
    const runaway: unknown[] = []
    runtime.on('runaway', ({ rule }) => runaway.push(rule))
    runtime.step()
    expect(passes).toEqual([5000, 5000, 0])
    expect(runaway).toEqual(['r_a', 'r_b', 'r_c'])
    runtime.step()
    expect(passes.slice(3)).toEqual([5000, 5000, 0]) // Fresh each step.
  })
  it('allow 64 sounds; juice has its own 64 and never costs a rule', async () => {
    const heard: boolean[] = []
    let landings = 0
    const phases = withRules((world) => {
      const [copy] = world.copies
      for (let i = 0; i < 1000; i++) addJuice(world, 'x_a', copy ?? null, { preset: 'hit', strength: 3 })
      landings = world.juiceCues.length
      for (let i = 0; i < 65; i++) heard.push(playSound(world, 'a_pop', 100))
    })
    const runtime = await started(beach(), phases)
    runtime.step()
    expect(landings).toBe(64)
    expect(heard.filter(Boolean)).toHaveLength(64)
    expect(heard.at(-1)).toBe(false)
  })
})

describe('the host', () => {
  it('pauses, steps and restarts', async () => {
    const runtime = createRuntime({ headless: true })
    expect(() => runtime.start()).toThrow('load')
    expect((await runtime.load({ ...beach(), format: 9 } as unknown as ProjectDoc, noAssets)).ok).toBe(false)
    expect((await runtime.load(beach(), noAssets)).ok).toBe(true)
    const states: string[] = []
    runtime.on('state', ({ state }) => states.push(state))
    expect(() => runtime.step()).toThrow('paused')
    runtime.start({ seed: 5 })
    runtime.resume() // Nothing drives a headless runtime but step().
    runtime.step(3)
    const third = runtime.hash()
    runtime.step(2)
    expect(runtime.inspect().step).toBe(4)
    expect(runtime.hash()).not.toBe(third)
    runtime.restart()
    runtime.step(3)
    expect(runtime.hash()).toBe(third)
    runtime.restart({ newSeed: true })
    runtime.step(3)
    expect(runtime.hash()).not.toBe(third)
    runtime.stop()
    expect(() => runtime.inspect()).toThrow('start')
    runtime.destroy()
    expect(states).toEqual(['paused', 'loaded', 'destroyed'])
  })
  it('picks the front Copy under a point', async () => {
    const runtime = await started(beach())
    runtime.step()
    runtime.placeCopy(2, { x: 0, y: 100 })
    expect(runtime.pick({ x: 2, y: 100 })).toEqual([
      { kind: 'copy', serial: 2, placement: 'c_1' },
      { kind: 'copy', serial: 1, placement: 'c_0' },
    ])
    expect(runtime.pick({ x: 8, y: 100 })).toEqual([])
  })
  it('replays a file, refuses one from another project, and notices a difference', async () => {
    const runtime = await open(yard, exercisePhases)
    runtime.startRecording()
    runtime.start({ seed: 3 })
    for (const frame of madeUpInput(3, 130)) runtime.step(1, frame)
    const replay = await decodeReplay(
      (await encodeReplay(runtime.stopRecording())) as Uint8Array<ArrayBuffer>,
    )
    expect([replay.steps, replay.hashes.length]).toEqual([130, 2])
    const said: string[] = []
    runtime.on('diagnostic', ({ code }) => said.push(code))
    runtime.start({ replay })
    runtime.step(130)
    expect([runtime.hash(), said]).toEqual([replay.finalHash, []])
    runtime.start({ replay: { ...replay, hashes: ['0'.repeat(16)] } })
    runtime.step(130)
    expect(said).toEqual(['replayDiffers'])
    await runtime.load(beach(), noAssets)
    expect(() => runtime.start({ replay })).toThrow('another project')
  })
  it('applies a live edit at the next step, keeping what rules have changed', async () => {
    const phases = withRules((world) => {
      const copy = findCopy(world, 2)
      if (world.step === 0 && copy) setValue(world, 'v_health', 1, copy)
    })
    const runtime = await started(beach(), phases)
    runtime.step(2)
    const before = runtime.snapshot()
    const next = beach()
    Object.assign(next.things[1]?.values[0] as object, { start: 50 })
    next.things = next.things.filter((thing) => thing.id !== 't_gull')
    next.scenes[0]?.copies.pop()
    const edits: unknown[] = []
    runtime.on('edited', (e) => edits.push(e))
    expect(runtime.replaceProject(next)).toMatchObject({ ok: true, needsSceneRestart: true })
    expect(runtime.inspect().copies).toHaveLength(6)
    expect(edits).toEqual([])
    runtime.step()
    expect(edits).toEqual([{ step: 2 }])
    expect(runtime.inspect().copies.map(({ serial, values }) => [serial, values.v_health])).toEqual([
      [1, undefined],
      [2, 1],
      [3, 50],
      [5, undefined],
      [6, undefined], // Still here: the scene keeps its Copies until it is entered again.
    ])
    expect(() => runtime.restore(before)).toThrow('another document')
    runtime.restart()
    runtime.step()
    expect(runtime.inspect().copies).toHaveLength(4)
    expect(runtime.replaceProject({ ...next, title: 7 } as unknown as ProjectDoc).ok).toBe(false)
  })
})

describe('snapshots', () => {
  it('put back everything: the same input then gives the same hashes', async () => {
    const steps = 260
    await fc.assert(
      fc.asyncProperty(fc.nat(150), fc.integer({ min: 1, max: 100 }), fc.nat(1000), async (n, m, seed) => {
        const runtime = await started(yard, exercisePhases, seed)
        const input = madeUpInput(seed, steps)
        for (const frame of input.slice(0, n)) runtime.step(1, frame)
        const snapshot = runtime.snapshot()
        const at = runtime.hash()
        const onward = () =>
          input.slice(n, n + m).map((frame) => {
            runtime.step(1, frame)
            return runtime.hash()
          })
        const first = onward()
        runtime.restore(snapshot)
        expect(runtime.hash()).toBe(at)
        expect(onward()).toEqual(first)
        runtime.restore(snapshot) // It is good for more than one use.
        expect(onward()).toEqual(first)
      }),
      { numRuns: 60 },
    )
  })
  it('can be taken after any step: 07 test 6, with a scene restart and a held control on the way', async () => {
    const runtime = await started(yard, exercisePhases, 11)
    const input = madeUpInput(11, 180)
    const taken = input.map((frame) => {
      runtime.step(1, frame)
      return { snapshot: runtime.snapshot(), hash: runtime.hash() }
    })
    taken.forEach(({ snapshot }, at) => {
      runtime.restore(snapshot)
      for (let next = at + 1; next < Math.min(at + 4, taken.length); next++) {
        runtime.step(1, input[next])
        expect(runtime.hash(), `step ${next} from ${at}`).toBe(taken[next]?.hash)
      }
    })
  })
  it('leave out no field that is hashed or carried', async () => {
    const runtime = await started(yard, exercisePhases)
    for (const frame of madeUpInput(1, 90)) runtime.step(1, frame)
    const { state } = runtime.snapshot() as { state: Record<string, unknown> }
    expect(Object.keys(state).sort()).toEqual(
      [...HASHED.world, ...HASHED.worldWhenSet, ...CARRIED.world].sort(),
    )
    const [copy] = state.copies as object[]
    expect(Object.keys(copy ?? {}).sort()).toEqual(
      [...HASHED.copy, ...HASHED.copyWhenSet, ...CARRIED.copy].sort(),
    )
  })
  it('cut the recording, so that its replay is still true', async () => {
    const runtime = await open(yard, exercisePhases)
    runtime.startRecording()
    runtime.start({ seed: 8 })
    const input = madeUpInput(8, 200)
    for (const frame of input.slice(0, 70)) runtime.step(1, frame)
    const snapshot = runtime.snapshot()
    for (const frame of input.slice(70, 150)) runtime.step(1, frame)
    runtime.restore(snapshot)
    for (const frame of input.slice(150)) runtime.step(1, frame)
    const replay = runtime.stopRecording()
    expect(replay.steps).toBe(120)
    runtime.start({ replay })
    runtime.step(120)
    expect(runtime.hash()).toBe(replay.finalHash)
  })
  it('raise nothing for the host', async () => {
    const runtime = await started(yard, exercisePhases)
    runtime.step(20)
    const snapshot = runtime.snapshot()
    runtime.step(20)
    let raised = 0
    for (const event of ['savedValuesChanged', 'sceneChanged', 'speech', 'diagnostic', 'state'] as const) {
      runtime.on(event, () => raised++)
    }
    runtime.restore(snapshot)
    expect(raised).toBe(0)
  })
})

/** A world in which nothing is empty, so that every field can be changed. */
function fullWorld(): World {
  const project = structuredClone(yard)
  const world = newWorld(newGame(project), { seed: 6 })
  const phases = exercisePhases()
  for (const frame of madeUpInput(6, 150)) stepWorld(world, frame, phases)
  return world
}
const changed = (value: unknown): unknown => {
  if (typeof value === 'number') return value + 1
  if (typeof value === 'string') return `${value}!`
  if (typeof value === 'boolean') return !value
  if (value === null || value === undefined) return 1
  if (Array.isArray(value)) return [...value, 1]
  return { ...value, extra: 1 }
}

// Written out, and not read from the tables in world.ts, or a wrong entry there would agree with itself.
const words = (text: string) => text.split(' ')
const HASHED = {
  world: words(
    'step sceneStep scene startScene frozen copies nextSerial projectValues sceneValues timers randomRules ' +
      'randomTraits input taken highlight camera moments contacts pace failures speech request',
  ),
  worldWhenSet: words('ended'),
  copy: words(
    'serial thing layer x y height vx vy vh wishX wishY direction facing angle size opacity visible flipX flipY z ' +
      'fill look lookStep lookDone hitLook hitSize text shownText values timers traits movedBy steered falling ' +
      'support heightMove squashed car home age removed leaving onScreen',
  ),
  // Only when they are set.
  copyWhenSet: words('lookSpeed hitFlipX hitFlipY madeAt'),
  trait: words('type on resting settings requests memory readings'),
}
const CARRIED = {
  world: words('randomVisuals cameraBefore cameraSnap hits parted music ghosts'),
  copy: words('placement before shownFrom snap turned placed touched lastRule'),
  trait: [] as string[],
}

describe('the state hash', () => {
  const world = fullWorld()
  const base = hashWorld(world)
  const tables = [
    ['world', WORLD_FIELDS, world],
    ['copy', COPY_FIELDS, world.copies[1]],
    ['trait', TRAIT_FIELDS, world.copies.find((copy) => copy.traits.length > 0)?.traits[0]],
  ] as const
  const rows = tables.flatMap(([what, table, holder]) =>
    Object.entries(table).map(
      ([key, { keep }]) => [what, key, keep, holder as unknown as Record<string, unknown>] as const,
    ),
  )
  it.each(rows)('%s.%s: %s', (what, key, keep, holder) => {
    // 'fixed' fields are never written, and a few lists cannot hold a bare 1.
    if (key === 'game' || (key === 'copies' && holder === (world as unknown))) return
    const before = holder[key]
    const other = structuredClone(world.game.latest ? null : { ...world, game: null })
    holder[key] = key === 'traits' ? (before as unknown[]).slice(1) : changed(before)
    const [after, difference] = [hashWorld(world), firstDifference(other as unknown as World, world)]
    holder[key] = before
    const whenSet = what !== 'trait' && HASHED[`${what}WhenSet`].includes(key)
    expect(keep === 'hash').toBe(HASHED[what].includes(key))
    expect(keep === 'whenSet').toBe(whenSet)
    if (whenSet) expect(before).toBe(['madeAt', 'lookSpeed', 'ended'].includes(key) ? null : false)
    expect(keep === 'carry').toBe(CARRIED[what].includes(key))
    if (whenSet || HASHED[what].includes(key)) {
      expect(after).not.toBe(base)
      expect(difference).toContain(key)
    } else expect([after, difference]).toEqual([base, null])
    expect(hashWorld(world)).toBe(base)
  })
  it('tells apart which of the fields that count only when set is set', () => {
    const [, copy] = world.copies
    const set = (more: object) => {
      Object.assign(copy as object, more)
      const hash = hashWorld(world)
      Object.assign(copy as object, { hitFlipX: false, hitFlipY: false, madeAt: null, lookSpeed: null })
      return hash
    }
    const made = { maker: 1, x: 2, y: 3 }
    const all = [
      {},
      { hitFlipX: true },
      { hitFlipY: true },
      { hitFlipX: true, hitFlipY: true },
      { madeAt: made },
      // 0 holds the picture: that is a speed too.
      { lookSpeed: 0 },
      { lookSpeed: 50 },
    ]
    expect(new Set(all.map(set)).size).toBe(7)
    expect(set({})).toBe(base)
  })
  it('does not depend on watching', async () => {
    const plain = await started(yard, exercisePhases, 9)
    const watched = await started(yard, exercisePhases, 9)
    watched.trace({ level: 'detail', ruleIds: ['r_a'] })
    for (const frame of madeUpInput(9, 100)) {
      plain.step(1, frame)
      watched.step(1, frame)
      watched.inspect()
      watched.pick({ x: 100, y: 100 })
      watched.snapshot()
      expect(watched.hash()).toBe(plain.hash())
    }
    expect(watched.readTrace(90).map((entry) => entry.step)).toEqual([90, 91, 92, 93, 94, 95, 96, 97, 98, 99])
  })
  it('does not depend on juice', async () => {
    const calm = await started(yard, withPhases({}), 2)
    const juicy = await started(
      yard,
      withRules((world) => {
        for (const copy of world.copies) addJuice(world, 'x_a', copy, { preset: 'explosion', strength: 5 })
      }),
      2,
    )
    calm.step(50)
    juicy.step(50)
    expect(juicy.hash()).toBe(calm.hash())
  })
})

it('worldFrom gives a world that shares nothing with the snapshot', () => {
  const world = fullWorld()
  const snapshot = takeSnapshot(world, '')
  const before = JSON.stringify(snapshot)
  const copy = worldFrom(snapshot, world.game, world)
  for (const frame of madeUpInput(1, 20)) stepWorld(copy, frame, exercisePhases())
  stepWorld(copy, noInput(), exercisePhases())
  expect(JSON.stringify(snapshot)).toBe(before)
})
it('a runtime made without a canvas is headless', () => {
  expect(() => makeRuntime({}).destroy()).not.toThrow()
})

describe('fill and Looks', () => {
  it('fill starts as placed, is kept from 0 to 100, and is blended from the step before', async () => {
    const project = beach()
    Object.assign(project.scenes[0]?.copies[0] as object, { fill: 30 })
    const seen: number[][] = []
    const phases = withRules((world) => {
      const [first, second] = world.copies
      if (!first || !second) return
      seen.push([first.fill, first.before.fill, second.fill])
      setProperty(world, first, 'fill', world.step === 0 ? 250 : -5)
    })
    const runtime = await started(project, phases)
    runtime.step(3)
    expect(seen).toEqual([
      [30, 30, 100],
      [100, 100, 100],
      [0, 0, 100],
    ])
  })
  it("showing another Thing's Look shows this Thing's own of that name, or changes nothing", async () => {
    const project = beach()
    const add = (thing: number, id: string, name: string) => {
      const looks = project.things[thing]?.looks
      looks?.push({ ...(looks[0] as (typeof looks)[number]), id, name })
    }
    add(1, 'k_wave', 'Wave')
    add(2, 'k_flap', 'Wave')
    add(1, 'k_pinch', 'Pinch')
    const looks: (string | null)[] = []
    const phases = withRules((world) => {
      const gull = world.copies.find((copy) => copy.thing === 't_gull')
      if (!gull) return
      showLook(world, gull, world.step === 0 ? 'k_wave' : 'k_pinch')
      looks.push(gull.look)
    })
    const runtime = await started(project, phases)
    runtime.step(2)
    expect(looks).toEqual(['k_flap', 'k_flap'])
    const world = worldOf(project)
    const gull = copyAt(world, 3)
    showLook(world, gull, 'k_wave')
    Object.assign(gull, { lookStep: 9, lookDone: true })
    showLook(world, gull, 'k_flap') // Already showing, so it does not start again.
    expect([gull.look, gull.lookStep, gull.lookDone]).toEqual(['k_flap', 9, true])
    showLook(world, gull, 'k_gull')
    expect([gull.look, gull.lookStep, gull.lookDone]).toEqual(['k_gull', 0, false])
  })
})

type CopyState = World['copies'][number]
/** A world after its first step, without a runtime around it. */
function worldOf(project: ProjectDoc = beach(), seed = 1): World {
  const world = newWorld(newGame(project), { seed })
  stepWorld(world, noInput(), corePhases())
  return world
}
const onward = (world: World, phases = corePhases(), frame = noInput()) => stepWorld(world, frame, phases)
const copyAt = (world: World, i: number) => world.copies[i] as CopyState
const box = { box: 1, speaker: 1, thing: 't_crab', text: 'Hm.', name: '', choices: [], waits: true }

describe('what a step keeps and clears', () => {
  it('launches and requests last for one movement', () => {
    const project = beach()
    project.things[1]?.traits.push({ type: 'draggable', on: true, settings: {} })
    const world = worldOf(project)
    const crab = copyAt(world, 1)
    launch(world, crab, 0, 100)
    askTrait(world, crab, 'draggable', 'letGo')
    const seen: unknown[] = []
    const phases = withPhases({
      moveCopies: () => seen.push(crab.steered, [...(crab.traits[0]?.requests ?? [])]),
    })()
    onward(world, phases)
    onward(world, phases)
    expect(seen).toEqual(['launch', ['letGo'], null, []])
    stop(world, crab)
    expect([crab.steered, crab.vx, crab.vy]).toEqual(['stop', 0, 0])
  })
  it('a Copy that is leaving stays for the rules, then goes, and takes the highlight with it', () => {
    const world = worldOf()
    const [first, second] = [copyAt(world, 0), copyAt(world, 1)]
    world.highlight = second.serial
    removeAtEnd(world, first, 'projectile')
    let living = 0
    onward(
      world,
      withRules((w) => {
        living = w.copies.filter((copy) => !copy.removed).length
      })(),
    )
    expect([living, world.copies.length, world.highlight]).toEqual([6, 5, second.serial])
    removeCopy(world, second)
    onward(world)
    expect([world.copies.length, world.highlight]).toEqual([4, null])
  })
  it('one with Fades on leaves a picture for that long', () => {
    const project = beach()
    project.things[0]?.traits.push({ type: 'fades', on: true, settings: { fadeOut: 0.05 } })
    const world = worldOf(project)
    removeCopy(world, copyAt(world, 0))
    removeCopy(world, copyAt(world, 1))
    const left: number[][] = []
    for (let i = 0; i < 4; i++) {
      onward(world)
      left.push(world.ghosts.map((ghost) => ghost.left / ghost.total))
    }
    expect(left).toEqual([[2 / 3], [1 / 3], [], []])
    const off = worldOf(project)
    setTrait(off, copyAt(off, 0), 'fades', false)
    removeCopy(off, copyAt(off, 0))
    onward(off)
    expect(off.ghosts).toEqual([])
  })
  it('remembers how things were at its start, and blends nothing in the first step', () => {
    const world = newWorld(newGame(beach()), { seed: 1 })
    const snaps: boolean[][] = []
    const see = () => snaps.push([copyAt(world, 0).snap, world.cameraSnap])
    const move = withPhases({
      finishMoving: (w) => {
        const copy = copyAt(w, 0)
        see()
        w.camera.x += 100
        Object.assign(copy, { x: copy.x + 1, height: 5, angle: 6, size: 7, opacity: 8, fill: 9, facing: 45 })
      },
    })()
    onward(world, move)
    onward(world, move)
    const { before, x } = copyAt(world, 0)
    expect(before).toEqual({
      x: x - 1,
      y: 100,
      height: 5,
      angle: 6,
      size: 7,
      opacity: 8,
      fill: 9,
      facing: 45,
    })
    expect(world.cameraBefore.x).toBe(world.camera.x - 100)
    expect(snaps).toEqual([
      [true, true],
      [false, false],
    ])
    moveTo(world, copyAt(world, 0), x + 32, 100)
    expect(copyAt(world, 0).snap).toBe(false)
    moveTo(world, copyAt(world, 0), x + 65, 100)
    expect(copyAt(world, 0).snap).toBe(true)
  })
  it('age stands still while the scene is frozen', () => {
    const world = worldOf()
    onward(world)
    world.speech.open = box
    onward(world)
    onward(world)
    expect([world.frozen, copyAt(world, 0).age, world.sceneStep, world.step]).toEqual([true, 1, 1, 3])
    world.speech.open = null
    onward(world)
    expect([copyAt(world, 0).age, world.sceneStep]).toEqual([2, 2])
  })
  it('entering a scene forgets everything about the last one, and starts its music', () => {
    const project = beach()
    Object.assign(project.scenes[0] as object, { music: 'a_song' })
    const world = worldOf(project)
    expect(world.music).toMatchObject({ track: 'a_song', since: 0 })
    onward(world)
    world.pace = { r_a: { x: 1 } }
    world.failures = { r_a: { inARow: 3, off: true } }
    world.speech = {
      ...world.speech,
      queue: [box],
      open: box,
      choice: 3,
      highlight: 2,
      openFor: 9,
      nextBox: 7,
    }
    world.taken = { controls: 1, pointer: true }
    world.timers = [{ name: 'x', left: 9 }]
    world.highlight = 1
    world.ghosts = [{ copy: copyAt(world, 0), left: 5, total: 5 }]
    world.hits = [{ copy: 1, what: { kind: 'edge', side: 0 }, side: 0, time: 0 }]
    world.parted = [{ a: 1, b: 2 }]
    world.contacts.touching = [{ a: 1, b: 2, time: 0, side: null }]
    playMusic(world, null)
    setValue(world, 'v_tide', 4)
    restartScene(world)
    onward(world)
    expect(world).toMatchObject({ sceneStep: 0, frozen: false, highlight: null, sceneValues: { v_tide: 0 } })
    expect([world.pace, world.failures, world.timers]).toEqual([{}, {}, []])
    expect([world.ghosts, world.hits, world.parted]).toEqual([[], [], []])
    expect(world.contacts).toEqual({ began: [], touching: [], ended: [] })
    expect(world.taken).toEqual({ controls: 0, pointer: false })
    expect(world.speech).toEqual({ queue: [], open: null, openFor: 0, highlight: 1, choice: 0, nextBox: 7 })
    expect(world.music).toEqual({ track: 'a_song', since: 2, volume: 100 })
  })
  it.each(['rules', 'traits', 'visuals'] as const)('chance(%s) moves only its own stream', (stream) => {
    const world = worldOf()
    const now = () => structuredClone([world.randomRules, world.randomTraits, world.randomVisuals])
    const before = now()
    const drawn = chance(world, stream)
    const at = ['rules', 'traits', 'visuals'].indexOf(stream)
    expect(drawn).toBe(nextFraction(structuredClone(before[at]) as Stream))
    now().forEach((words, i) => {
      if (i === at) expect(words).not.toEqual(before[i])
      else expect(words).toEqual(before[i])
    })
  })
})

describe('changes', () => {
  it('juice says where it landed, layer included', () => {
    const world = worldOf()
    const crab = copyAt(world, 1)
    addJuice(world, 'x_a', crab, { preset: 'hit', strength: 3 })
    addJuice(world, 'x_a', null, { preset: 'hit', strength: 3 })
    const { serial, layer, x, y, height } = crab
    expect(world.juiceCues).toMatchObject([
      { copy: serial, layer, x, y, height },
      { copy: null, layer: null },
    ])
  })
  it('a turn by a rule leaves a mark for that step, even to where it faced already', async () => {
    const seen: boolean[] = []
    const phases = withPhases({
      runRules: (world) => {
        const crab = copyAt(world, 1)
        if (world.step === 1) turnTo(world, crab, crab.angle) // Not by a rule.
        startRule(world, 'r_a')
        if (world.step === 0) turnTo(world, crab, crab.angle)
        if (world.step === 2) sendHome(world, crab)
        endRule(world)
      },
      finishMoving: (world) => void seen.push(copyAt(world, 1).turned),
    })
    const runtime = await started(beach(), phases)
    runtime.step(4)
    expect(seen).toEqual([true, false, true, false])
  })
  it('a launch turns the facing only when the new one is 5 degrees nearer', () => {
    const world = worldOf()
    const crab = copyAt(world, 1)
    // Between 0 and 45 the middle is 22.5, so 24 is too little and 26 is enough.
    launch(world, crab, 24, 100)
    expect([crab.facing, crab.direction, crab.angle, crab.steered]).toEqual([0, 24, 24, 'launch'])
    launch(world, crab, 26, 100)
    expect(crab.facing).toBe(45)
    launch(world, crab, 180, 4) // Below 5 px/s only the velocity changes.
    expect([crab.vx, crab.direction, crab.facing]).toEqual([-4, 26, 45])
    launch(world, crab, 90, -100)
    expect([crab.vy, crab.direction]).toEqual([-100, 270])
  })
  it('setting the height ends a fall and any move already under way', () => {
    const world = worldOf(structuredClone(yard))
    const copy = copyAt(world, 0)
    hop(world, copy, 30)
    expect([copy.falling, copy.vh > 0]).toEqual([true, true])
    copy.support = { kind: 'copy', serial: 2 } as unknown as CopyState['support']
    setHeight(world, copy, 12)
    expect([copy.falling, copy.vh, copy.height, copy.heightMove]).toEqual([false, 0, 12, null])
    expect(copy.support).toBe(null)
    setHeight(world, copy, 60, 0.5)
    expect(copy.heightMove).toEqual({ from: 12, to: 60, k: 0, n: 30 })
    setHeight(world, copy, 3)
    expect([copy.height, copy.heightMove]).toEqual([3, null])
    drop(world, copy)
    expect([copy.falling, copy.vh]).toEqual([true, 0])
  })
  it("a placement may change its Thing's settings and switches", () => {
    const project = beach()
    const settings = { speed: 50 }
    project.things[1]?.traits.push(
      { type: 'chaser', on: true, settings },
      { type: 'draggable', on: false, settings: {} },
    )
    Object.assign(project.scenes[0]?.copies[1] as object, {
      traits: { chaser: { settings: { speed: 75 } }, draggable: { on: true } },
    })
    const world = worldOf(project)
    const told = [1, 2].map((i) => copyAt(world, i).traits.map(({ on, settings: { speed } }) => [on, speed]))
    expect(told).toEqual([
      [
        [true, 75],
        [true, undefined],
      ],
      [
        [true, 50],
        [false, undefined],
      ],
    ])
  })
  it('at most 5,000 Copies live at once, placed or made, and removed ones make room', () => {
    const project = beach()
    const [scene] = project.scenes
    const [copy] = scene?.copies ?? []
    if (!scene || !copy) throw new Error('no scene')
    scene.copies = Array.from({ length: 4999 }, (_, i) => ({ ...copy, id: `c_${i}` }))
    const make = (world: World) => createCopy(world, 't_crab', 'l_main', { x: 0, y: 0, height: 0 }) !== null
    const world = worldOf(project)
    expect([make(world), make(world)]).toEqual([true, false])
    expect(world.diagnostics.map(({ code }) => code)).toEqual(['runaway.copies'])
    removeCopy(world, copyAt(world, 0))
    expect([make(world), make(world)]).toEqual([true, false])
    scene.copies = Array.from({ length: 5001 }, (_, i) => ({ ...copy, id: `c_${i}` }))
    const full = worldOf(project)
    expect(full.copies).toHaveLength(5000)
    expect(full.diagnostics.map(({ code }) => code)).toEqual(['runaway.copies'])
  })
  it('bringing to the front spends the budget', () => {
    const world = worldOf()
    const crab = copyAt(world, 1)
    expect(toFront(world, crab)).toBe(true)
    expect(crab.z).toBe(1)
    expect(toFront(world, crab, false)).toBe(true)
    expect(crab.z).toBe(-1)
    expect(world.budget.spent.tests).toBe(12)
    world.budget.spent.tests = BUDGETS.tests
    expect(toFront(world, crab)).toBe(false)
    expect(crab.z).toBe(-1)
  })
  it('saved Values that no rule could have set are passed over', () => {
    const project = beach()
    project.values.push(
      { id: 'v_best', name: 'Best', type: 'number', start: 4, saved: true },
      { id: 'v_name', name: 'Name', type: 'text', start: 'Al', saved: true },
    )
    const starts = (saved: SavedValues) => newWorld(newGame(project), { seed: 1, saved }).projectValues
    for (const odd of [Number.NaN, Number.POSITIVE_INFINITY, '4', true])
      expect(starts({ v_best: odd }).v_best).toBe(4)
    expect(starts({ v_best: 9, v_name: 'x'.repeat(20_000) })).toMatchObject({
      v_best: 9,
      v_name: 'x'.repeat(10_000),
    })
  })
  it('a trait this version does not know does nothing, and unfinished rules are listed', async () => {
    const project = beach([rule('r_gap', [when('x_a', null)], []), rule('r_ok', [when('x_b', 'always')], [])])
    Object.assign(project.things[1] as object, {
      traits: [
        { type: 'jetpack', on: true, settings: { fuel: 3 } },
        { type: 'draggable', on: true, settings: {} },
      ],
    })
    Object.assign(project.scenes[0]?.copies[1] as object, { traits: { jetpack: { on: true } } })
    let unfinished: string[] = []
    const runtime = await started(
      project,
      withRules((world) => {
        unfinished = [...world.game.unfinished]
      }),
    )
    runtime.step(2)
    expect(runtime.inspect({ copies: [2] }).copies[0]?.traitsOn).toEqual(['draggable'])
    expect(unfinished).toEqual(['r_gap'])
    const next = structuredClone(project)
    Object.assign(next.scenes[0]?.rules.items[1] as object, { when: [when('x_b', null)] })
    runtime.replaceProject(next)
    runtime.step()
    expect(unfinished).toEqual(['r_gap', 'r_ok'])
  })
})

/** A runtime with every device replaced by one that writes down what it is told. */
async function watched(project: ProjectDoc, phases?: () => Phase[]) {
  const said: string[] = []
  const frames: Partial<InputFrame>[] = []
  let clock: ClockHandlers | null = null
  let fail = false
  const load = (who: string) => async (doc: ProjectDoc) => {
    said.push(`${who} ${doc.title}`)
    if (fail) throw new Error('no picture')
    return []
  }
  const nothing = () => {}
  const runtime = makeRuntime({ canvas: {} as HTMLCanvasElement }, phases?.(), {
    createGamePicture: () => ({
      load: load('picture'),
      draw: nothing,
      play: () => said.push('play'),
      rest: nothing,
      setPreferences: nothing,
      toView: (point) => point,
      speechAt: () => null,
      destroy: nothing,
    }),
    createInput: () => ({
      read: () => tidyFrame(frames.shift() ?? {}),
      setProject: (doc) => said.push(`input ${doc.title}`),
      setScene: (scene) => said.push(`scene ${scene}`),
      setPreferences: nothing,
      release: nothing,
      destroy: nothing,
    }),
    createAudio: () => ({
      load: load('audio'),
      play: nothing,
      rest: nothing,
      resumeAt: nothing,
      setPreferences: nothing,
      pause: nothing,
      resume: nothing,
      stop: nothing,
      onBlocked: nothing,
      destroy: nothing,
    }),
    createClock: (handlers) => {
      clock = handlers
      return { start: nothing, stop: nothing }
    },
  })
  await runtime.load(project, noAssets)
  return {
    runtime,
    said,
    frames,
    clock: clock as unknown as ClockHandlers,
    breakLoading: () => (fail = true),
  }
}

describe('a live edit', () => {
  const titled = (title: string): ProjectDoc => ({ ...beach(), title })
  it('reaches the picture, the controls and the sounds when it takes effect, or at a restart', async () => {
    const { runtime, said, breakLoading } = await watched(titled('one'))
    const all = (title: string) => [`input ${title}`, 'scene s_beach', `picture ${title}`, `audio ${title}`]
    expect(said).toEqual(['input one', 'picture one', 'audio one'])
    runtime.start({ seed: 1, paused: true })
    runtime.step()
    said.length = 0
    const off = runtime.on('edited', () => said.push('edited'))
    runtime.replaceProject(titled('two'))
    expect(said).toEqual([])
    runtime.step()
    expect(said).toEqual([...all('two'), 'edited', 'play'])
    off()
    said.length = 0
    runtime.replaceProject(titled('three'))
    runtime.restart()
    expect(said).toEqual(all('three'))
    said.length = 0
    runtime.stop()
    runtime.replaceProject(titled('four'))
    expect(said).toEqual(['input four', 'picture four', 'audio four'])
    const codes: string[] = []
    runtime.on('diagnostic', ({ code }) => codes.push(code))
    breakLoading()
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {})
    runtime.replaceProject(titled('five'))
    await new Promise((done) => setTimeout(done))
    quiet.mockRestore()
    expect(codes).toEqual(['assetsFailed', 'assetsFailed'])
  })
  it('made after a stop is not undone by one that was waiting', async () => {
    const runtime = await started(titled('one'))
    runtime.step()
    runtime.replaceProject({ ...titled('two'), values: [] })
    runtime.stop()
    runtime.replaceProject(titled('three'))
    runtime.start({ seed: 1 })
    runtime.step()
    expect(runtime.inspect().projectValues).toHaveProperty('v_score')
  })
  it('keeps held and taken controls on the same control when the list changes', async () => {
    const project = beach()
    const control = (id: string): ProjectDoc['controls'][number] => ({
      id,
      name: id,
      player: 1,
      keys: [],
      gamepad: [],
    })
    project.controls = [control('i_fire'), control('i_gone')]
    const seen: unknown[] = []
    const phases = withRules((world) => {
      if (world.step === 1) world.taken.controls = 1
      seen.push([isHeld(world, 'i_fire'), world.input.held, world.input.released, world.taken.controls])
      world.taken.controls = world.step === 1 ? 1 : 0
    })
    const runtime = await started(project, phases)
    runtime.step(1, { held: 3 })
    runtime.step(1, { held: 3 })
    runtime.replaceProject({ ...project, controls: [control('i_new'), control('i_jump'), control('i_fire')] })
    runtime.step(1, { held: 4 })
    runtime.step(1, { held: 4 })
    expect(seen).toEqual([
      [true, 3, 0, 0],
      [false, 3, 0, 1],
      [false, 4, 0, 4],
      [true, 4, 0, 0],
    ])
  })
  it('moves the bits of controls just let go as well', () => {
    const project = beach()
    const control = (id: string): ProjectDoc['controls'][number] => ({
      id,
      name: id,
      player: 1,
      keys: [],
      gamepad: [],
    })
    project.controls = [control('i_fire'), control('i_gone')]
    const world = worldOf(project)
    Object.assign(world.input, { held: 1, pressed: 3, released: 1 })
    replaceGame(world, newGame({ ...project, controls: [control('i_new'), control('i_fire')] }))
    expect(world.input).toMatchObject({ held: 2, pressed: 2, released: 2 })
  })
  it('leaves the shape of the running scene alone until it is entered again', async () => {
    let shape: unknown[] = []
    const runtime = await started(
      beach(),
      withRules((world) => {
        const { width, layers, copies } = world.game.index.scenes.get('s_beach') ?? {}
        shape = [
          width,
          layers?.map(({ id }) => id),
          copies?.length,
          world.game.index.layers.get('l_main')?.scene,
        ]
      }),
    )
    runtime.step()
    const next = beach()
    const [scene] = next.scenes
    Object.assign(scene as object, {
      width: 900,
      copies: [],
      layers: [{ ...scene?.layers[0], id: 'l_other' }],
    })
    expect(runtime.replaceProject(next).needsSceneRestart).toBe(true)
    runtime.step()
    expect(shape).toEqual([640, ['l_main'], 6, 's_beach'])
    runtime.restart()
    runtime.step()
    expect(shape).toEqual([900, ['l_other'], 0, undefined])
  })
  it('may delete the scene being played, and everything can still be asked', async () => {
    const project = beach()
    const [scene] = project.scenes
    if (!scene) throw new Error('no scene')
    const other = {
      ...scene,
      id: 's_two',
      values: [],
      copies: [],
      layers: scene.layers.map((l) => ({ ...l, id: 'l_two' })),
    }
    project.scenes.push(other)
    const runtime = await started(project)
    runtime.step(2)
    const seen: unknown[] = []
    runtime.on('edited', () => {
      seen.push([
        runtime.inspect().scene,
        runtime.inspect().copies,
        runtime.pick({ x: 5, y: 5 }),
        runtime.hash().length,
        runtime.snapshot().step,
      ])
    })
    const next = { ...project, scenes: [other], firstScene: 's_two' }
    runtime.replaceProject(next)
    runtime.step()
    expect(seen).toEqual([
      ['s_beach', [], [], 16, 1],
      ['s_two', [], [], 16, 2],
    ])
    expect(runtime.inspect()).toMatchObject({ scene: 's_two', sceneTime: 0 })
    // In a new scene the edit shows in full, so its snapshots are those of the edited project.
    expect(runtime.snapshot().project).toBe((await started(next)).snapshot().project)
  })
})

describe('recordings tell the truth', () => {
  /** Plays back what was recorded and says whether it ends the same. */
  const isTrue = (runtime: Runtime) => {
    const replay = runtime.stopRecording()
    const said: string[] = []
    const off = runtime.on('diagnostic', ({ code }) => said.push(code))
    runtime.start({ replay })
    runtime.step(replay.steps)
    off()
    expect([runtime.hash(), said]).toEqual([replay.finalHash, []])
    return replay.steps
  }
  const recording = async (seed: number) => {
    const runtime = await open(yard, exercisePhases)
    runtime.startRecording()
    runtime.start({ seed })
    const play = (from: number, to: number) => {
      for (const frame of madeUpInput(seed, 400).slice(from, to)) runtime.step(1, frame)
    }
    return { runtime, play }
  }
  it('after going back, and then forward again', async () => {
    const { runtime, play } = await recording(4)
    play(0, 30)
    const early = runtime.snapshot()
    play(30, 100)
    const late = runtime.snapshot()
    runtime.restore(early)
    runtime.restore(late)
    play(200, 230)
    expect(isTrue(runtime)).toBe(30)
  })
  it('after going to a step that was reached in another way', async () => {
    const { runtime, play } = await recording(4)
    play(0, 30)
    const early = runtime.snapshot()
    play(30, 80)
    const other = runtime.snapshot()
    runtime.restore(early)
    play(200, 290) // Past step 79 by another road.
    const here = runtime.snapshot()
    runtime.restore(early)
    play(200, 290)
    runtime.restore(other)
    expect(() => runtime.restore(here)).not.toThrow()
    expect(isTrue(runtime)).toBe(120)
  })
  it('after going back more than once along the same road', async () => {
    const { runtime, play } = await recording(4)
    const taken = [0, 20, 40, 60].map((from) => {
      play(from, from + 20)
      return runtime.snapshot()
    })
    runtime.restore(taken[2] as never)
    play(200, 210)
    runtime.restore(taken[1] as never)
    play(300, 310)
    runtime.restore(taken[1] as never)
    runtime.restore(taken[0] as never)
    play(100, 170)
    expect(isTrue(runtime)).toBe(90)
  })
  it('from the very step where the roads part, and back along the newer road', async () => {
    const { runtime, play } = await recording(4)
    play(0, 30)
    const fork = runtime.snapshot()
    play(30, 31)
    const old = runtime.snapshot()
    runtime.restore(fork)
    play(200, 220)
    const newer = runtime.snapshot()
    play(220, 260)
    runtime.restore(newer) // Still on the recorded road, so it carries on.
    play(300, 310)
    runtime.restore(old) // Step 30 again, but not as recorded.
    play(0, 5)
    expect(isTrue(runtime)).toBe(60)
  })
  it('after a road was left twice, and then met beyond both forks', async () => {
    const { runtime, play } = await recording(4)
    const [eight, twenty, thirty] = [9, 12, 10].map((steps, i) => {
      play(i * 12, i * 12 + steps)
      return runtime.snapshot()
    })
    if (!eight || !twenty || !thirty) throw new Error('no snapshots')
    runtime.restore(thirty)
    play(200, 210)
    runtime.restore(eight)
    play(220, 250)
    runtime.restore(twenty) // Before the first fork, but after the second.
    play(300, 310)
    expect(isTrue(runtime)).toBe(39)
  })
  it('up to the moment a Copy is moved by hand', async () => {
    const { runtime, play } = await recording(4)
    play(0, 30)
    runtime.placeCopy(1, { x: 5, y: 5 })
    play(30, 60)
    expect(isTrue(runtime)).toBe(30)
  })
  it('and a replay gives way to a snapshot from another run', async () => {
    const { runtime, play } = await recording(4)
    play(0, 150)
    const replay = runtime.stopRecording()
    const other = await recording(4)
    other.runtime.start({ seed: 77 })
    other.play(0, 20)
    const elsewhere = other.runtime.snapshot()
    runtime.start({ replay })
    runtime.step(30)
    const said: string[] = []
    runtime.on('diagnostic', ({ code }) => said.push(code))
    runtime.restore(elsewhere)
    runtime.step(130)
    expect(said).not.toContain('replayDiffers')
  })
  it('after a snapshot from an earlier run', async () => {
    const { runtime, play } = await recording(4)
    play(0, 30)
    const old = runtime.snapshot()
    runtime.startRecording()
    runtime.start({ seed: 99 })
    play(0, 50)
    runtime.restore(old)
    play(0, 20)
    expect(isTrue(runtime)).toBe(50)
  })
  it('and a replay being watched can be gone through both ways', async () => {
    const { runtime, play } = await recording(4)
    play(0, 150)
    const replay = runtime.stopRecording()
    runtime.start({ replay })
    runtime.step(30)
    const early = runtime.snapshot()
    runtime.step(60)
    const late = runtime.snapshot()
    runtime.restore(early)
    runtime.restore(late)
    runtime.step(60)
    expect(runtime.hash()).toBe(replay.finalHash)
  })
  it('after a fault in the engine, which the replay meets at the same step', async () => {
    const runtime = await open(
      yard,
      withRules((world) => {
        if (world.step === 59) throw new Error('fault')
      }),
    )
    runtime.startRecording()
    runtime.start({ seed: 2 })
    runtime.step(59, { held: 1 })
    expect(() => runtime.step(1, { held: 2 })).toThrow('fault')
    const replay = runtime.stopRecording()
    expect([replay.steps, replay.hashes.length]).toEqual([60, 1])
    runtime.start({ replay })
    runtime.step(59)
    expect(() => runtime.step()).toThrow('fault')
    expect(runtime.hash()).toBe(replay.finalHash)
  })
  it('an answer from the page is played once, recorded, and forgotten by a restore', async () => {
    const answers: unknown[] = []
    const runtime = await open(
      beach(),
      withRules((world) => {
        answers.push(world.input.reply)
      }),
    )
    runtime.startRecording()
    runtime.start({ seed: 1 })
    runtime.trace({ level: 'rules' })
    runtime.step()
    const snapshot = runtime.snapshot()
    runtime.replySpeech(3, 2)
    runtime.step(2)
    expect(answers).toEqual([null, { box: 3, reply: 2 }, null])
    expect(runtime.readTrace(0).map(({ step }) => step)).toEqual([0, 1, 2])
    runtime.replySpeech(4, 'continue')
    runtime.restore(snapshot)
    expect(runtime.readTrace(0).map(({ step }) => step)).toEqual([0])
    runtime.step()
    expect(answers.at(-1)).toBe(null)
    runtime.replySpeech(5, 1)
    runtime.step()
    expect(runtime.stopRecording().changes).toEqual([[2, { reply: { box: 5, reply: 1 } }]])
  })
})

it('says once a second how long steps and pictures take', async () => {
  const { runtime, clock } = await watched(beach())
  const stats: { framesPerSecond: number; stepMs: number; drawMs: number }[] = []
  runtime.on('stats', (e) => stats.push(e))
  let now = 0
  const time = vi.spyOn(performance, 'now').mockImplementation(() => now)
  runtime.start({ seed: 1 })
  for (let i = 0; i < 125; i++) {
    now += 20
    clock.step()
    clock.draw(1)
  }
  time.mockRestore()
  runtime.pause()
  expect(stats).toEqual([
    { framesPerSecond: 50, stepMs: 0, drawMs: 0 },
    { framesPerSecond: 50, stepMs: 0, drawMs: 0 },
  ])
})

describe('Cars', () => {
  const garage = (on = true, angle?: number) => {
    const project = beach()
    project.things[1]?.traits.push(
      { type: 'chaser', on: !on, settings: {} },
      { type: 'car', on, settings: {} },
    )
    Object.assign(project.scenes[0]?.copies[1] as object, {
      facing: 90,
      ...(angle === undefined ? {} : { angle }),
    })
    const world = worldOf(project)
    return { world, car: copyAt(world, 1), state: () => copyAt(world, 1).car }
  }
  it('point the way they were placed: by angle, else by facing', () => {
    expect(garage().car).toMatchObject({
      angle: 90,
      facing: 90,
      car: { heading: 90, steer: 0, home: 90, drive: null },
    })
    expect(garage(true, 200).car).toMatchObject({ angle: 200, facing: 180, car: { heading: 200 } })
    const parked = garage(false)
    expect(parked.car).toMatchObject({ angle: 0, facing: 90 })
    expect(copyAt(parked.world, 0).car).toBe(null)
  })
  it('are made with the pose they had before already right', () => {
    const { world } = garage()
    const at = { thing: 't_crab', layer: 'l_main', x: 0, y: 0 }
    const poses = [{ facing: 90 }, { angle: 200 }].map((way) => addCopy(world, { ...at, ...way })?.before)
    expect(poses).toMatchObject([
      { angle: 90, facing: 90 },
      { angle: 200, facing: 180 },
    ])
  })
  it('are shoved by a launch, and turned by pointing them', () => {
    const { world, car } = garage()
    launch(world, car, 0, 100)
    expect(car).toMatchObject({
      vx: 100,
      vy: 0,
      direction: 0,
      angle: 90,
      facing: 90,
      steered: 'launch',
      car: { heading: 90 },
    })
    turnTo(world, car, 180)
    expect(car).toMatchObject({ vx: 100, angle: 180, facing: 180, car: { heading: 180 } })
    Object.assign(car.car as object, { steer: 0.5 })
    stop(world, car)
    expect(car).toMatchObject({ vx: 0, car: { steer: 0, heading: 180 } })
    sendHome(world, car)
    expect(car).toMatchObject({ angle: 90, facing: 90, car: { heading: 90 } })
  })
  it('are driven for one step by a rule, the last one asked for', () => {
    const { world, car, state } = garage()
    driveTo(world, car, car.x, car.y + 50, 40)
    driveTo(world, car, car.x - 50, car.y, 400)
    expect(state()?.drive).toEqual({ angle: 180, power: 100 })
    let seen: unknown = null
    onward(world, withPhases({ moveCopies: (w) => (seen = copyAt(w, 1).car?.drive) })())
    expect([seen, state()?.drive]).toEqual([{ angle: 180, power: 100 }, null])
    driveTo(world, car, car.x, car.y, 100)
    expect(state()?.drive?.power).toBe(0)
    driveTo(world, copyAt(world, 0), 1, 1, 100)
    expect(copyAt(world, 0).car).toBe(null)
  })
  it('take over from another mover along its velocity, or its facing when slow', () => {
    const fast = garage(false)
    Object.assign(fast.car, { vx: -3, vy: 4 })
    setTrait(fast.world, fast.car, 'car', true)
    expect(fast.car).toMatchObject({ vx: -3, vy: 4, car: { heading: direction(-3, 4) } })
    expect(fast.car.angle).toBe(direction(-3, 4))
    const slow = garage(false)
    Object.assign(slow.car, { vx: -3, vy: 3 })
    Object.assign(slow.car.car as object, { stuck: 9, backing: 9, steer: 1 })
    setTrait(slow.world, slow.car, 'car', true)
    expect(slow.car.car).toMatchObject({ heading: 90, stuck: 0, backing: 0, steer: 0 })
  })
  it('come back whole from a snapshot', () => {
    const { world, car } = garage()
    Object.assign(car.car as object, {
      heading: 12.5,
      steer: -0.3,
      stuck: 7,
      backing: 20,
      lastX: 1,
      lastY: 2,
    })
    const before = hashWorld(world)
    const snapshot = takeSnapshot(world, '')
    for (const key of ['heading', 'steer', 'stuck', 'backing', 'lastX', 'lastY', 'home'] as const) {
      const state = car.car as NonNullable<CopyState['car']>
      state[key] += 1
      expect(hashWorld(world), key).not.toBe(before)
      state[key] -= 1
      state[key] = (copyAt(worldFrom(snapshot, world.game, world), 1).car as typeof state)[key]
    }
    expect(hashWorld(worldFrom(snapshot, world.game, world))).toBe(before)
  })
  it('and traits nobody knows are passed over when controls are listed', () => {
    const project = beach()
    for (const type of ['toString', 'constructor', '__proto__', 'wings'])
      project.things[1]?.traits.push({ type: type as never, on: true, settings: {} })
    expect(controlsUsed(project, 's_beach')).toEqual([])
  })
  it('bring up the stick and the slide button on touch screens', () => {
    const project = beach()
    const roles = ['left', 'right', 'up', 'down', 'action1', 'action2'] as const
    project.controls = roles.map((role) => ({
      id: `i_${role}`,
      name: role,
      player: 1,
      role,
      keys: [],
      gamepad: [],
    }))
    const uses = (settings: Record<string, string>) => {
      Object.assign(project.things[1] as object, { traits: [{ type: 'car', on: true, settings }] })
      return controlsUsed(project, 's_beach')
        .map((id) => id.slice(2))
        .join(' ')
    }
    expect(uses({})).toBe('left right up down action1')
    expect(uses({ slideControl: 'action2' })).toBe('left right up down action2')
    expect(uses({ slideControl: 'off' })).toBe('left right up down')
    expect(uses({ controlledBy: 'rules', slideControl: 'off' })).toBe('')
  })
})

describe('sharp pictures', () => {
  /** The same game with every picture drawn this many times larger. */
  const enlarged = (times: number): ProjectDoc => {
    const project = structuredClone(yard)
    project.picture = 'smooth'
    for (const look of project.things.flatMap((thing) => thing.looks)) {
      look.density = times
      for (const facing of look.facings) {
        if (!facing || !('frames' in facing)) continue
        for (const frame of facing.frames)
          for (const key of ['x', 'y', 'w', 'h'] as const) frame[key] *= times
      }
    }
    return project
  }
  it('change nothing in the game: hashes, picking and where pictures fall', async () => {
    const [plain, sharp] = [
      await started(enlarged(1), exercisePhases, 3),
      await started(enlarged(4), exercisePhases, 3),
    ]
    for (const frame of madeUpInput(3, 150)) {
      plain.step(1, frame)
      sharp.step(1, frame)
      expect(sharp.hash()).toBe(plain.hash())
      const point = { x: frame.pointers[0]!.x / 16, y: frame.pointers[0]!.y / 16 }
      expect(sharp.pick(point)).toEqual(plain.pick(point))
    }
    const pictures = [1, 4].map((times) => {
      const world = worldOf(enlarged(times))
      return world.copies.map((copy) => drawItemOf(world, copy).picture)
    })
    expect(pictures[1]).toEqual(pictures[0])
  })
  it('a Look with sixteen facings turns by 22.5 degrees, once 2.5 nearer', () => {
    const project = beach()
    const look = project.things[1]?.looks[0]
    if (look) look.facings = Array.from({ length: 16 }, () => look.facings[0] ?? null)
    const world = worldOf(project)
    const crab = copyAt(world, 1)
    // The middle is 11.25. At 12.4 the next one is 2.3 nearer, and at 12.5 it is 2.5.
    const faced = [12.4, 12.5, 22.5].map((degrees) => {
      launch(world, crab, degrees, 100)
      return crab.facing
    })
    expect(faced).toEqual([0, 22.5, 22.5])
    turnTo(world, crab, 340)
    expect(crab.facing).toBe(337.5)
  })
  it('take this much memory', () => {
    const project = beach()
    project.picture = 'smooth'
    const crab = project.things[1]
    if (!crab?.looks[0]) throw new Error('no Look')
    const frames = (count: number, w: number, h: number) => ({
      frames: Array.from({ length: count }, (_, i) => ({ image: 'a_all', x: i * w, y: 0, w, h })),
    })
    for (const thing of project.things) for (const look of thing.looks) look.facings = [null]
    const mb = (width: number, height: number, count = 1) => (width * height * count * 16) / 3 / 2 ** 20
    // Spec 03: 40 by 48 units at density 4, 8 facings of 10 frames, is about 14 MB.
    Object.assign(crab.looks[0], { density: 4, facings: [frames(80, 160, 192), { mirrorOf: 0 }] })
    expect(pictureMemory(project, 's_beach')).toBeCloseTo(mb(168, 200, 80), 6)
    expect(pictureMemory(project, 's_beach')).toBeCloseTo(14, 0)
    // The same frame twice is one picture, and one drawn at 1 is enlarged 4 times.
    const [one] = frames(1, 16, 16).frames
    Object.assign(crab.looks[0], { density: 1, facings: [{ frames: [one, one] }] })
    expect(pictureMemory(project, 's_beach')).toBeCloseTo(mb(72, 72), 6)
    project.picture = 'pixel'
    expect(pictureMemory(project, 's_beach')).toBeCloseTo((24 * 24 * 4) / 2 ** 20, 6)
    Object.assign(crab.looks[0], { density: 4, facings: [frames(1, 160, 192)] })
    expect(pictureMemory(project, 's_beach')).toBeCloseTo((48 * 56 * 4) / 2 ** 20, 6)
    // Only what the scene shows or its rules can make.
    const [scene] = project.scenes
    if (!scene) throw new Error('no scene')
    scene.copies = []
    expect(pictureMemory(project, 's_beach')).toBe(0)
    // Tiles have 8 pixels round them, and everything else 4.
    const [layer] = scene.layers
    if (!layer) throw new Error('no layer')
    const tiles = [{ shape: 'open' as const, height: 0 }]
    project.tilesets = [
      {
        ...{ id: 'u_one', name: 'One', image: 'a_all', view: 'flat', tileWidth: 16, tileHeight: 16 },
        ...{ margin: 0, spacing: 0, tiles },
      },
    ]
    layer.tiles = { tileset: 'u_one', columns: 1, rows: 1, cells: encodeCells([1]) }
    expect(pictureMemory(project, 's_beach')).toBeCloseTo((32 * 32 * 4) / 2 ** 20, 6)
    delete layer.tiles
    const make = { id: 'x_m', act: 'copy.createAt', with: { thing: 'g_baddies', x: 0, y: 0 } }
    scene.rules.items = [rule('r_1', [], [], { rules: [rule('r_2', [], [make])] })]
    expect(pictureMemory(project, 's_beach')).toBeGreaterThan(0)
    expect(pictureMemory(project, 's_gone')).toBe(0)
  })
})

it('the sound of a Look never reaches the simulation', async () => {
  const loud = structuredClone(yard)
  const plays = [
    { kind: 'steady' },
    { kind: 'bySpeed', fullSpeed: 90 },
    { kind: 'everyDistance', distance: 8 },
  ] as const
  loud.assets.push({
    ...(loud.assets[0] as ProjectDoc['assets'][number]),
    id: 'a_hum',
    kind: 'sound',
    file: `assets/${'1'.repeat(64)}.wav`,
  })
  loud.things
    .flatMap((thing) => thing.looks)
    .forEach((look, i) => {
      look.sound = { sound: 'a_hum', volume: 80, plays: plays[i % 3] ?? plays[0] }
    })
  for (const phases of [exercisePhases, () => standardPhases()]) {
    const [quiet, noisy] = [await started(yard, phases, 7), await started(loud, phases, 7)]
    for (const frame of madeUpInput(7, 200)) {
      quiet.step(1, frame)
      noisy.step(1, frame)
      expect(noisy.hash()).toBe(quiet.hash())
    }
    expect(JSON.stringify(noisy.snapshot().state)).toBe(JSON.stringify(quiet.snapshot().state))
  }
})

describe('what has no height', () => {
  /** An isometric beach with these, made in this order. The Bubble is flat, the Crab is a person of 40. */
  const scene = (first: string, second: string, flat: { shape: object; frame: object; anchor: object }) => {
    const project = beach()
    const [place] = project.scenes
    const [bubble, crab] = project.things.map((thing) => thing.looks[0])
    if (!place || !bubble || !crab) throw new Error('no scene')
    place.view = { kind: 'isometric', tile: { width: 32, height: 32 } }
    const image = 'a_all'
    Object.assign(bubble, { shape: flat.shape, anchor: flat.anchor, solidHeight: 0 })
    bubble.facings = [{ frames: [{ image, x: 0, y: 0, w: 1, h: 1, ...flat.frame }] }]
    Object.assign(crab, {
      shape: { kind: 'box', x: -4, y: -4, w: 8, h: 8 },
      anchor: { x: 8, y: 40 },
      solidHeight: 40,
    })
    crab.facings = [{ frames: [{ image, x: 0, y: 0, w: 16, h: 44 }] }]
    return (x: number, y: number) => {
      place.copies = [first, second].map((thing, i) => {
        const at = thing === 't_crab' ? { x, y } : { x: 200, y: 200 }
        return { id: `c_${i}`, thing, layer: 'l_main', ...at }
      })
      const world = worldOf(project)
      const drawn = drawOrder(
        place.view,
        world.copies.map((copy) => drawItemOf(world, copy)),
      )
      return { world, front: drawn.at(-1)?.copy.thing }
    }
  }
  const orders = [
    ['t_bubble', 't_crab'],
    ['t_crab', 't_bubble'],
  ] as const
  it.each(orders)('a puddle is under a person wherever they stand: %s, then %s', (first, second) => {
    const puddle = {
      shape: { kind: 'box', x: -32, y: -32, w: 64, h: 64 },
      frame: { w: 128, h: 64 },
      anchor: { x: 64, y: 32 },
    }
    const at = scene(first, second, puddle)
    for (const [x, y] of [
      [200, 200],
      [170, 170],
      [230, 230],
      [170, 230],
      [164, 200],
      [200, 164],
    ] as const)
      expect(at(x, y).front, `${x}, ${y}`).toBe('t_crab')
    // It can still be touched, because there it counts as 1 high.
    const { world } = at(200, 200)
    const flat = world.copies.find(({ thing }) => thing === 't_bubble') as CopyState
    expect([bodyOf(world, flat)?.z1, drawItemOf(world, flat).box.z1]).toEqual([1, 0])
  })
  it.each(orders)(
    'an open wall is behind those inside it and in front of those behind it: %s, then %s',
    (first, second) => {
      const wall = {
        shape: { kind: 'box', x: -32, y: -32, w: 64, h: 64 },
        frame: { w: 128, h: 144 },
        anchor: { x: 64, y: 112 },
      }
      const at = scene(first, second, wall)
      for (const [x, y] of [
        [200, 200],
        [172, 172],
        [228, 172],
        [240, 200],
      ] as const)
        expect(at(x, y).front, `inside or before, ${x}, ${y}`).toBe('t_crab')
      for (const [x, y] of [
        [160, 160],
        [160, 200],
        [200, 160],
      ] as const)
        expect(at(x, y).front, `behind, ${x}, ${y}`).toBe('t_bubble')
    },
  )
})

it.each([true, false])('a shadow choice of %s never reaches the simulation', async (shadow) => {
  const chosen = structuredClone(yard)
  for (const thing of chosen.things) thing.shadow = shadow
  const [plain, other] = [await started(yard, exercisePhases, 7), await started(chosen, exercisePhases, 7)]
  for (const frame of madeUpInput(7, 100)) {
    plain.step(1, frame)
    other.step(1, frame)
    expect(other.hash()).toBe(plain.hash())
  }
  expect(JSON.stringify(other.snapshot().state)).toBe(JSON.stringify(plain.snapshot().state))
})

it('a layer that lies on the ground says so for each of its Copies, and never reaches the simulation', async () => {
  const chosen = structuredClone(yard)
  for (const scene of chosen.scenes) for (const layer of scene.layers) layer.liesOnGround = true
  const said = (project: typeof yard) => {
    const world = worldOf(structuredClone(project))
    return new Set(world.copies.map((copy) => drawItemOf(world, copy).liesOnGround))
  }
  expect([said(yard), said(chosen)]).toEqual([new Set([undefined]), new Set([true])])
  const [plain, other] = [await started(yard, exercisePhases, 7), await started(chosen, exercisePhases, 7)]
  for (const frame of madeUpInput(7, 100)) {
    plain.step(1, frame)
    other.step(1, frame)
    expect(other.hash()).toBe(plain.hash())
  }
  expect(JSON.stringify(other.snapshot().state)).toBe(JSON.stringify(plain.snapshot().state))
})

it.each([33, 77.7, 100, 133.3])(
  'at size %d, a shape has its edges on the grid for touching and drawing alike',
  (size) => {
    const world = worldOf(structuredClone(yard))
    for (const copy of world.copies) {
      Object.assign(copy, { x: 10 + 1 / 1024, y: 7.5, height: 3, hitSize: size })
      const [body, drawn] = [bodyOf(world, copy), drawItemOf(world, copy).box]
      if (!body) continue
      for (const key of ['x0', 'y0', 'x1', 'y1', 'z0', 'z1'] as const) {
        expect(Number.isInteger(body[key] * 1024), key).toBe(true)
        if (key !== 'z1') expect(drawn[key]).toBe(body[key])
      }
    }
  },
)
it('fixed layers and backdrops are flat, with the tile size of the scene', () => {
  for (const kind of ['flat', 'isometric'] as const) {
    const project = beach()
    const [scene] = project.scenes
    const [layer] = scene?.layers ?? []
    if (!scene || !layer) throw new Error('no scene')
    const tile = { width: 48, height: 24 }
    scene.view = { kind, tile }
    const world = worldOf(project)
    expect(viewOf(world, layer)).toEqual({ kind, tile })
    for (const other of [{ fixed: true }, { parallax: { x: 0.5, y: 1 } }])
      expect(viewOf(world, { ...layer, ...other })).toEqual({ kind: 'flat', tile })
  }
})
