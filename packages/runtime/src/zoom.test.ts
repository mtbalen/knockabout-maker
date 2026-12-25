// The camera's zoom, from the rule to the picture, through the runtime as a host sees it.
import type { CopyPlacement, Layer, ProjectDoc, Rule, Scene, ValueData } from '@knockabout/model'
import { describe, expect, it } from 'vitest'
import { createRuntime, type Runtime } from './index.ts'
import { cameraDrawn, closestZoom } from './presenter/render/zoom.ts'
import { zoomCamera } from './sim/core/index.ts'
import { type InputFrame, noInput } from './sim/core/input.ts'
import { newGame, newWorld, standardPhases, stepWorld } from './sim/core/step.ts'
import {
  act,
  compare,
  f,
  type GameWords,
  once,
  projectOf,
  R,
  rule,
  set,
  V,
  when,
} from './sim/rules/kit.test.ts'

const starts = () => when('scene.starts')
const zoom = (to: number | string, seconds: number | string) =>
  act('camera.zoom', {
    zoom: typeof to === 'string' ? f(to) : to,
    seconds: typeof seconds === 'string' ? f(seconds) : seconds,
  })
/** Every step, what the rules read goes into Values. */
const reads = (): Rule =>
  rule([], [set('v_zoom', f('[camera.zoom]')), set('v_x', f('[camera.x]')), set('v_y', f('[camera.y]'))])
const base = (words: Partial<GameWords> = {}, scene: Partial<Scene> = {}): ProjectDoc => {
  const project = projectOf({
    things: { crab: {}, ...words.things },
    copies: [['crab', 'crab', { x: 320, y: 180 }]],
    ...words,
    values: { v_zoom: 0, v_x: 0, v_y: 0, v_n: 0, ...words.values },
    rules: [reads(), ...(words.rules ?? [])],
  })
  Object.assign(project.scenes[0] as Scene, scene)
  return project
}
async function start(project: ProjectDoc): Promise<Runtime> {
  const runtime = createRuntime({ headless: true })
  const report = await runtime.load(project, { get: async () => new Blob() })
  expect(report.findings.filter(({ level }) => level === 'unfinished' || level === 'refuse')).toEqual([])
  runtime.start({ seed: 1, paused: true })
  return runtime
}
const value = (runtime: Runtime, id: string): ValueData | undefined => runtime.inspect().projectValues[id]
/** What a rule reads after each of these steps. The camera moves at the end of a step, so one step behind. */
const zooms = (runtime: Runtime, count: number): number[] =>
  Array.from({ length: count }, () => {
    runtime.step()
    return value(runtime, 'v_zoom') as number
  })
const pointer = (x: number, y: number, state: 'down' | 'hover' | 'up' = 'hover'): Partial<InputFrame> => ({
  ...noInput(),
  pointers: [{ id: 1, state, x: x * 16, y: y * 16 }],
})
const layer = (id: string, more: Partial<Layer>): Layer => ({
  ...{ id, name: id, visible: true, opacity: 100, fixed: false, parallax: { x: 1, y: 1 } },
  ...more,
})
const at = (id: string, x: number, y: number, more: Partial<CopyPlacement> = {}) =>
  [id, 'crab', { x, y, ...more }] as [string, string, Partial<CopyPlacement>]

describe('zooming', () => {
  it('is 100 until a rule asks, jumps over 0 seconds, and is read from the next step on', async () => {
    const runtime = await start(
      base({ rules: [rule([when('input.pressed', { control: 'i_fire' })], [zoom(200, 0)])] }),
    )
    expect(zooms(runtime, 2)).toEqual([100, 100])
    runtime.step(1, { ...noInput(), held: 1 })
    expect(value(runtime, 'v_zoom')).toBe(100)
    expect(zooms(runtime, 3)).toEqual([200, 200, 200])
  })
  it('starts fast, slows down and ends exactly when it should', async () => {
    const runtime = await start(base({ rules: [rule([starts()], [zoom(150, 0.4)])] }))
    const seen = zooms(runtime, 27)
    expect(seen[0]).toBe(100)
    const steps = seen.slice(1).map((n, i) => n - (seen[i] as number))
    expect(steps[0]).toBeCloseTo(50 * (1 - (23 / 24) ** 2), 1)
    for (let i = 1; i < 24; i++) expect(steps[i]).toBeLessThan(steps[i - 1] as number)
    expect(seen[12]).toBeCloseTo(100 + 50 * 0.75, 1)
    expect(seen[23]).toBeLessThan(150)
    expect(seen.slice(24)).toEqual([150, 150, 150])
  })
  it('carries on when asked again for the same, in every step', async () => {
    const one = zooms(await start(base({ rules: [rule([starts()], [zoom(150, 0.4)])] })), 30)
    const always = zooms(await start(base({ rules: [rule([], [zoom(150, 0.4)])] })), 30)
    expect(always).toEqual(one)
  })
  it('takes over from where the last one has got to, with its whole time ahead', async () => {
    const runtime = await start(
      base({
        rules: [
          rule([starts()], [zoom(200, 1)]),
          rule([compare(f('[scene.time]'), '>=', 0.5)], [zoom(100, 0.5)], once),
        ],
      }),
    )
    const seen = zooms(runtime, 64)
    const [before, after] = [seen[30] as number, seen[31] as number]
    expect(before).toBeCloseTo(175, 0)
    expect(after).toBeLessThan(before)
    expect(before - after).toBeCloseTo((before - 100) * (1 - (29 / 30) ** 2), 1)
    expect(seen[59]).toBeGreaterThan(100)
    expect(seen.slice(60)).toEqual([100, 100, 100, 100])
  })
  it('follows a goal that moves in every step', async () => {
    const runtime = await start(base({ rules: [rule([], [zoom('100 + min([scene.time] * 60, 60)', 0.2)])] }))
    const seen = zooms(runtime, 120)
    expect(seen[60]).toBeGreaterThan(145)
    for (let i = 1; i < 120; i++) expect(seen[i]).toBeGreaterThanOrEqual(seen[i - 1] as number)
    expect(seen[119]).toBe(160)
  })
  it('a jump cuts a zoom short, even to where it was going', async () => {
    const runtime = await start(
      base({
        rules: [
          rule([starts()], [zoom(200, 1)]),
          rule([compare(f('[scene.time]'), '>=', 0.25)], [zoom(200, 0)], once),
        ],
      }),
    )
    const seen = zooms(runtime, 20)
    expect(seen[15]).toBeLessThan(150)
    expect(seen.slice(16)).toEqual([200, 200, 200, 200])
  })
  it('back to where it is now, it stops', async () => {
    const both = rule([], [zoom(200, 0.5), zoom('[camera.zoom]', 0.5)])
    expect(zooms(await start(base({ rules: [both] })), 5)).toEqual([100, 100, 100, 100, 100])
  })
  it('stays between 25 and 400, and leaves out what is no number', async () => {
    for (const [asked, got] of [
      [1, 25],
      [-50, 25],
      [25, 25],
      [400, 400],
      [401, 400],
      [1e9, 400],
    ] as const) {
      const runtime = await start(base({ rules: [rule([starts()], [zoom(asked, 0)])] }))
      expect(zooms(runtime, 2)[1]).toBe(got)
    }
  })
  it('does nothing when it is there already, or when asked for what is no number', () => {
    const world = newWorld(newGame(base()), { seed: 1 })
    zoomCamera(world, 100, 5) // It is there already.
    zoomCamera(world, Number.NaN, 0)
    expect(world.camera).toEqual({ x: 0, y: 0 })
    expect(world.diagnostics.map(({ code }) => code)).toEqual(['notFinite'])
  })
  it('starts at 100 again in each scene, and when a scene is restarted', async () => {
    const runtime = await start(
      base({
        rules: [
          rule([starts()], [zoom(200, 0.1)]),
          rule([when('input.pressed', { control: 'i_fire' })], [act('scene.restart')]),
        ],
      }),
    )
    expect(zooms(runtime, 10).at(-1)).toBe(200)
    runtime.step(1, { ...noInput(), held: 1 })
    expect(zooms(runtime, 1)).toEqual([100])
  })
  it('waits while a speech box freezes the scene', async () => {
    const say = act('speech.say', { who: R('crab'), text: 'Stop', freeze: 'sceneWaits' })
    const runtime = await start(
      base({
        rules: [
          rule([starts()], [zoom(200, 0.5)]),
          rule([compare(f('[scene.time]'), '>=', 0.1)], [say], once),
        ],
      }),
    )
    runtime.step(20)
    expect(runtime.inspect().frozen).toBe(true)
    runtime.step(1, {
      ...noInput(),
      reply: { box: runtime.inspect().speech?.box as number, reply: 'continue' },
    })
    // Seven steps of thirty had gone when it froze.
    const [first] = zooms(runtime, 1)
    expect(first).toBeCloseTo(200 - 100 * (23 / 30) ** 2, 1)
  })
})

describe('what the zoomed camera sees', () => {
  const picked = async (project: ProjectDoc) => {
    const runtime = await start(project)
    runtime.step(3)
    return (x: number, y: number) =>
      runtime.pick({ x, y }).flatMap((hit) => (hit.kind === 'copy' ? [hit.placement?.slice(2)] : []))
  }
  const zoomed = (to: number) => [rule([starts()], [zoom(to, 0)])]

  it('picks what is drawn there: ground, backdrop and fixed layers', async () => {
    const layers = [
      layer('l_sky', { parallax: { x: 0, y: 0 } }),
      layer('l_hills', { parallax: { x: 0.5, y: 0.5 } }),
      layer('l_main', {}),
      layer('l_hud', { fixed: true }),
    ]
    const copies = [
      at('sky', 40, 40, { layer: 'l_sky' }),
      at('hills', 280, 90, { layer: 'l_hills' }),
      at('ground', 360, 200),
      at('hud', 600, 20, { layer: 'l_hud' }),
    ]
    const hits = await picked(base({ layers, copies, rules: zoomed(200) }))
    // 40 and 20 from the middle, twice as far.
    expect(hits(400, 220)).toEqual(['ground'])
    expect(hits(400 + 15, 220 + 15)).toEqual(['ground'])
    expect(hits(400 + 17, 220)).toEqual([])
    expect(hits(360, 200)).toEqual([])
    // The camera is at 320, 180, so the backdrop has not moved. One and a half times as large.
    expect(hits(320 - 60, 180 - 135)).toEqual(['hills'])
    expect(hits(320 - 60 + 11, 45)).toEqual(['hills'])
    expect(hits(320 - 60 + 13, 45)).toEqual([])
    expect(hits(40, 40)).toEqual(['sky'])
    expect(hits(600 + 7, 20)).toEqual(['hud'])
    expect(hits(600 + 9, 20)).toEqual([])
  })
  it('gives rules the pointer on the plane, in both views', async () => {
    const pointed = [set('v_x', f('[pointer.x]')), set('v_y', f('[pointer.y]'))]
    for (const isometric of [false, true]) {
      const runtime = await start(
        base(
          { isometric, rules: [...zoomed(200), rule([], pointed)] },
          isometric ? { cameraStart: { x: 100, y: 100 } } : {},
        ),
      )
      runtime.step(2)
      runtime.step(1, pointer(420, 220))
      // 100 and 40 from the middle of the view are 50 and 20 on the picture.
      const wanted = isometric ? [100 + 20 + 25, 100 + 20 - 25] : [370, 200]
      expect([value(runtime, 'v_x'), value(runtime, 'v_y')]).toEqual(wanted)
    }
  })
  it('says what is on screen, closer and further', async () => {
    const rules = (to: number) => [
      ...zoomed(to),
      rule(
        [when('copy.isOnScreen', { who: R('crab') })],
        [act('value.add', { amount: 1, value: V('v_n') })],
        { loop: { kind: 'each', of: R('crab') } },
      ),
    ]
    const copies = [at('a', 320, 180), at('b', 490, 180), at('c', 700, 180), at('d', 1700, 180)]
    const hud = at('hud', 630, 10, { layer: 'l_hud' })
    const layers = [layer('l_main', {}), layer('l_hud', { fixed: true })]
    for (const [to, wanted] of [
      [100, 3],
      [200, 2],
      [50, 4],
    ] as const) {
      const runtime = await start(
        base({ copies: [...copies, hud], layers, rules: rules(to) }, { width: 2000 }),
      )
      runtime.step(4)
      const before = value(runtime, 'v_n') as number
      runtime.step(1)
      expect((value(runtime, 'v_n') as number) - before).toBe(wanted)
    }
  })
  it('drags a Copy with the pointer', async () => {
    const things = { crab: { traits: { draggable: {} } } }
    const runtime = await start(base({ things, rules: zoomed(200) }))
    runtime.step(2, pointer(320, 180))
    runtime.step(1, pointer(320, 180, 'down'))
    runtime.step(1, pointer(420, 240, 'down'))
    expect(runtime.inspect().copies[0]).toMatchObject({ x: 370, y: 210 })
  })
  it('wraps at the edge of what is seen', async () => {
    const things = { crab: { traits: { screenWrap: { edge: 'view' }, projectile: { speed: 600 } } } }
    const runtime = await start(
      base({ things, copies: [at('crab', 440, 180)], rules: zoomed(200) }, { width: 2000 }),
    )
    const places: number[] = []
    for (let i = 0; i < 12; i++) {
      runtime.step()
      places.push(runtime.inspect().copies[0]?.x as number)
    }
    // It leaves at 480, half a view of 320 from the middle, and comes back at 160, with 8 on each side.
    expect(Math.max(...places)).toBeLessThanOrEqual(490)
    expect(Math.min(...places)).toBeGreaterThanOrEqual(152)
    expect(Math.min(...places)).toBeLessThan(165)
  })
})

describe('the camera within the scene', () => {
  const target = { crab: { traits: { cameraTarget: { deadZoneWidth: 0, deadZoneHeight: 0 } } } }
  const wide = { width: 2000, height: 1000 }
  const place = (runtime: Runtime) => {
    const { x, y } = runtime.inspect().camera
    return [x, y]
  }
  it('may go nearer to the edge when closer, and shows nothing beyond it', async () => {
    for (const [to, wanted] of [
      [100, [320, 180]],
      [200, [160, 90]],
      [400, [80, 45]],
      [50, [640, 360]],
      // The scene is less tall than what is seen: centred.
      [25, [1000, 500]],
    ] as const) {
      const runtime = await start(
        base(
          { things: target, copies: [at('crab', 10, 10)], rules: [rule([starts()], [zoom(to, 0)])] },
          wide,
        ),
      )
      runtime.step(1)
      expect(place(runtime)).toEqual(wanted)
    }
  })
  it('never shows what is beyond while it zooms out, though it follows smoothly', async () => {
    const runtime = await start(
      base(
        {
          things: target,
          copies: [at('crab', 1990, 990)],
          rules: [
            rule([starts()], [zoom(400, 0)]),
            rule([compare(f('[scene.time]'), '>=', 0.1)], [zoom(50, 0.3)], once),
          ],
        },
        wide,
      ),
    )
    runtime.step(7)
    for (let i = 0; i < 40; i++) {
      runtime.step()
      const [x, y, now] = ['v_x', 'v_y', 'v_zoom'].map((id) => value(runtime, id) as number) as [
        number,
        number,
        number,
      ]
      expect(x + 320 / (now / 100)).toBeLessThanOrEqual(2000.02)
      expect(y + 180 / (now / 100)).toBeLessThanOrEqual(1000.02)
    }
    expect(place(runtime)).toEqual([2000 - 640, 1000 - 360])
  })
  it('stays where it is without a target, and turns about the middle', async () => {
    const runtime = await start(base({ rules: [rule([starts()], [zoom(50, 0.2)])] }))
    runtime.step(20)
    expect(place(runtime)).toEqual([320, 180])
  })
  it('keeps its middle on the ground of an isometric scene, at any zoom', async () => {
    for (const to of [50, 200]) {
      const words = {
        isometric: true,
        things: target,
        copies: [at('crab', -100, 50)],
        rules: [rule([starts()], [zoom(to, 0)])],
      }
      const runtime = await start(base(words))
      runtime.step(2)
      expect(place(runtime)).toEqual([0, 50])
    }
  })
})

describe('state', () => {
  const project = (to = 200) =>
    base({
      things: { crab: { traits: { cameraTarget: {} } } },
      rules: [rule([starts()], [zoom(to, 0.5)])],
    })
  it('is carried by snapshots, in the middle of a zoom', async () => {
    const same = project()
    const [one, two] = [await start(same), await start(same)]
    one.step(10)
    const kept = one.snapshot()
    one.step(30)
    two.restore(kept)
    expect(two.hash()).not.toBe(one.hash())
    two.step(30)
    expect(two.hash()).toBe(one.hash())
    expect(value(two, 'v_zoom')).toBe(200)
    one.restore(kept)
    one.step(30)
    expect(one.hash()).toBe(two.hash())
  })
  it('is the same again in a replay', async () => {
    const runtime = createRuntime({ headless: true })
    await runtime.load(project(), { get: async () => new Blob() })
    runtime.startRecording()
    runtime.start({ seed: 1, paused: true })
    runtime.step(20)
    const hash = runtime.hash()
    const replay = runtime.stopRecording()
    runtime.start({ replay, paused: true })
    runtime.step(20)
    expect(runtime.hash()).toBe(hash)
  })
  it('counts in the hash away from 100, and while on its way, but not at 100', async () => {
    // Two worlds that differ in the camera alone: no rule of theirs reads it.
    const hashes = async (to: number, seconds: number, steps: number) => {
      const plain = base({
        rules: [rule([when('input.pressed', { control: 'i_fire' })], [zoom(to, seconds)])],
      })
      ;(plain.scenes[0] as Scene).rules.items.shift()
      const [pressed, other] = [await start(plain), await start(plain)]
      for (const [runtime, held] of [
        [pressed, 1],
        [other, 2],
      ] as const) {
        runtime.step(1, { ...noInput(), held })
        runtime.step(steps)
      }
      return pressed.hash() === other.hash()
    }
    expect(await hashes(100, 0.1, 10)).toBe(true)
    expect(await hashes(200, 0, 10)).toBe(false)
    expect(await hashes(200, 5, 1)).toBe(false)
  })
  it('leaves nothing behind when it is back at 100', () => {
    const world = newWorld(newGame(base({ rules: [rule([starts()], [zoom(200, 0), zoom(200, 0)])] })), {
      seed: 1,
    })
    stepWorld(world, noInput(), standardPhases())
    expect(Object.keys(world.camera).sort()).toEqual(['x', 'y', 'zoom'])
    world.camera.glide = { from: 200, to: 100, step: 0, steps: 2 }
    stepWorld(world, noInput(), standardPhases())
    stepWorld(world, noInput(), standardPhases())
    expect(Object.keys(world.camera).sort()).toEqual(['x', 'y'])
  })
})

describe('what is drawn', () => {
  const world = (words: Partial<GameWords>, scene: Partial<Scene> = {}) => {
    const made = newWorld(newGame(base(words, scene)), { seed: 1 })
    const phases = standardPhases()
    return {
      made,
      step: (count = 1) => {
        for (let i = 0; i < count; i++) stepWorld(made, noInput(), phases)
      },
    }
  }
  const later = (to: number, seconds: number) =>
    rule([compare(f('[scene.time]'), '>=', 0.1)], [zoom(to, seconds)], once)
  it('blends between steps, and jumps when the zoom takes no time', () => {
    const { made, step } = world({ rules: [later(200, 0.5)] })
    step(8)
    const [before, now] = [made.cameraBefore.zoom ?? 100, made.camera.zoom ?? 100]
    expect(now).toBeGreaterThan(before)
    expect(cameraDrawn(made, 0.5, false)).toEqual({
      ...{ at: { x: 320, y: 180 }, zoom: (before + now) / 2, zooming: { least: before, end: 200 } },
    })
    const jump = world({ rules: [later(200, 0)] })
    jump.step(7)
    expect(jump.made.camera.zoom).toBe(200)
    expect(cameraDrawn(jump.made, 0.1, false).zoom).toBe(200)
  })
  it('with less motion, goes to the end at once, while rules read the same as ever', () => {
    const { made, step } = world({ rules: [later(50, 0.5)] })
    step(8)
    expect(made.camera.zoom).toBeGreaterThan(90)
    expect(cameraDrawn(made, 0.5, true)).toMatchObject({ zoom: 50, zooming: { least: 50, end: 50 } })
    expect(cameraDrawn(made, 0.5, false).zoom).toBeGreaterThan(90)
    step(40)
    expect(cameraDrawn(made, 0.5, true).zoom).toBe(50)
  })
  it('with less motion, shows nothing beyond the scene either', () => {
    const things = { crab: { traits: { cameraTarget: {} } } }
    const words = { things, copies: [at('crab', 10, 10)], rules: [later(50, 0.5)] }
    const { made, step } = world(words, { width: 2000, height: 1000 })
    step(8)
    expect(made.camera.x).toBeLessThan(400)
    expect(cameraDrawn(made, 1, true).at).toEqual({ x: 640, y: 360 })
    const loose = { crab: { traits: { cameraTarget: { keepInside: false } } } }
    const free = world({ ...words, things: loose }, { width: 2000, height: 1000 })
    free.step(8)
    expect(cameraDrawn(free.made, 1, true).at).toEqual({ x: free.made.camera.x, y: free.made.camera.y })
  })
  it('keeps pictures large enough for the closest zoom its rules may ask for', () => {
    expect(closestZoom(base())).toBe(1)
    expect(closestZoom(base({ rules: [rule([], [zoom(50, 0)])] }))).toBe(1)
    const nested = rule([], [], { rules: [rule([], [zoom(150, 0)]), rule([], [zoom(250, 0)])] })
    expect(closestZoom(base({ shared: [nested] }))).toBe(2.5)
    expect(closestZoom(base({ rules: [rule([], [zoom(900, 0)])] }))).toBe(4)
    expect(closestZoom(base({ rules: [rule([], [zoom('[v_n]', 0)])] }))).toBe(4)
  })
})
