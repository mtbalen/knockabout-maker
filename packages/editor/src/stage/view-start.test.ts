import type { ProjectDoc, Scene, SettingData, Thing } from '@knockabout/model'
import { createRuntime } from '@knockabout/runtime'
import { describe, expect, test } from 'vitest'
import { beach } from '../../../model/src/testing.ts'
import { layerShift, startFrame } from './geometry.ts'
import { followable, followWith, moveView } from './view-commands.ts'
import { asItStarts, fitsView, followedIn, heldInside, viewStart } from './view-start.ts'

type Settings = Record<string, SettingData>
/** The beach, three screens wide and two high, where the Things named are followed. */
function shore(follows: Record<string, Settings> = {}, view: 'flat' | 'isometric' = 'flat') {
  const project = beach()
  const [scene] = project.scenes as [Scene]
  Object.assign(scene, { width: 1920, height: 720, cameraStart: { x: 700, y: 300 } })
  // One of each.
  scene.copies = scene.copies.filter(
    (copy, i, all) => all.findIndex(({ thing }) => thing === copy.thing) === i,
  )
  scene.view = { kind: view, tile: { width: 32, height: 32 } }
  for (const [id, settings] of Object.entries(follows))
    thingOf(project, id).traits.push({ type: 'cameraTarget', on: true, settings })
  return { project, scene }
}
const thingOf = (project: ProjectDoc, id: string) => project.things.find((each) => each.id === id) as Thing
const put = (scene: Scene, thing: string, more: Partial<Scene['copies'][0]>) =>
  Object.assign(scene.copies.find((copy) => copy.thing === thing) ?? {}, more)
/** Where the engine has its camera after the first step. */
async function engine(project: ProjectDoc) {
  const runtime = createRuntime({ headless: true })
  await runtime.load(project, { get: async () => new Blob() })
  runtime.start({ seed: 1 })
  runtime.step(1)
  return runtime.inspect().camera
}

describe('the view starts where the engine puts it', () => {
  const cases: Record<string, (view: 'flat' | 'isometric') => { project: ProjectDoc; scene: Scene }> = {
    'nothing is followed': (view) => shore({}, view),
    'one is followed': (view) => {
      const made = shore({ t_crab: {} }, view)
      put(made.scene, 't_crab', { x: 900, y: 400 })
      return made
    },
    'it is in a corner': (view) => {
      const made = shore({ t_crab: {} }, view)
      put(made.scene, 't_crab', { x: 1900, y: 10 })
      return made
    },
    'the view may leave the scene': (view) => {
      const made = shore({ t_crab: { keepInside: false } }, view)
      put(made.scene, 't_crab', { x: -50, y: 10 })
      return made
    },
    'two are followed, and the first one decides': (view) => {
      const made = shore({ t_crab: { keepInside: false }, t_gull: {} }, view)
      put(made.scene, 't_crab', { x: 20, y: 30 })
      put(made.scene, 't_gull', { x: 60, y: 500 })
      return made
    },
    'it looks ahead, high up': (view) => {
      const made = shore({ t_crab: { lookAhead: 80 } }, view)
      put(made.scene, 't_crab', { x: 800, y: 350, height: view === 'flat' ? 0 : 48 })
      return made
    },
    'a Copy has settings of its own': (view) => {
      const made = shore({ t_crab: {} }, view)
      const traits = { cameraTarget: { settings: { keepInside: false, lookAhead: 40 } } }
      put(made.scene, 't_crab', { x: 5, y: 5, traits })
      return made
    },
    'a Copy is not followed': (view) => {
      const made = shore({ t_crab: {} }, view)
      put(made.scene, 't_crab', { x: 900, traits: { cameraTarget: { on: false } } })
      return made
    },
    'it is on the screen, not in the scene': (view) => {
      const made = shore({ t_crab: {} }, view)
      const [main] = made.scene.layers
      made.scene.layers.push({ ...(main as Scene['layers'][0]), id: 'l_screen', name: 'Screen', fixed: true })
      put(made.scene, 't_crab', { x: 900, layer: 'l_screen' })
      return made
    },
    'the scene is one screen': (view) => {
      const made = shore({ t_crab: {} }, view)
      Object.assign(made.scene, { width: 640, height: 360 })
      return made
    },
  }
  for (const view of ['flat', 'isometric'] as const)
    for (const [name, make] of Object.entries(cases))
      test(`${view}: ${name}`, async () => {
        const { project, scene } = make(view)
        const [ours, real] = [viewStart(project, scene), await engine(project)]
        expect(Math.hypot(ours.x - real.x, ours.y - real.y)).toBeLessThan(0.05)
      })
})

test('the frame and the layers of the screen go where the view starts, and nothing is written into the game', () => {
  const { project, scene } = shore({ t_crab: {} })
  put(scene, 't_crab', { x: 900, y: 400 })
  expect(startFrame(project, scene)).toEqual({ x0: 580, y0: 220, x1: 1220, y1: 580 })
  const screen = { ...(scene.layers[0] as Scene['layers'][0]), fixed: true }
  expect(layerShift(project, scene, screen)).toEqual({ x: 580, y: 220 })
  const drawn = asItStarts(project, scene)
  expect(drawn.scenes[0]?.cameraStart).toEqual({ x: 900, y: 400 })
  expect(scene.cameraStart).toEqual({ x: 700, y: 300 })
  // The same game gives the same answer, so nothing is drawn anew.
  expect(asItStarts(project, scene)).toBe(drawn)
  const { project: free, scene: still } = shore()
  expect(asItStarts(free, still)).toBe(free)
})
test('a trait that is switched off moves the frame back, though the scene is the same', () => {
  const { project, scene } = shore({ t_crab: {} })
  put(scene, 't_crab', { x: 900, y: 400 })
  viewStart(project, scene)
  const next = followWith.run(project, { scene: scene.id, thing: null })
  expect(next.scenes[0]).toBe(scene)
  expect(viewStart(next, scene)).toEqual({ x: 700, y: 300 })
})
test('held inside', () => {
  const { project, scene } = shore()
  expect(heldInside(project, scene, { x: 0, y: 0 })).toEqual({ x: 320, y: 180 })
  expect(heldInside(project, scene, { x: 5000, y: 5000 })).toEqual({ x: 1600, y: 540 })
  expect(fitsView(project, scene)).toBe(false)
  expect(fitsView(project, { ...scene, width: 640, height: 360 })).toBe(true)
  expect(fitsView(project, { ...scene, width: 640, height: 361 })).toBe(false)
  expect(
    fitsView(project, { ...scene, width: 640, height: 360, view: { ...scene.view, kind: 'isometric' } }),
  ).toBe(false)
})

describe('what is followed', () => {
  const names = (project: ProjectDoc) =>
    followedIn(project, project.scenes[0] as Scene).map(({ thing }) => thing.name)
  test('one is chosen, and the others are not followed any more', () => {
    const { project, scene } = shore({ t_crab: { lookAhead: 9 }, t_gull: {} })
    const at = { scene: scene.id }
    const gull = followWith.run(project, { ...at, thing: 't_gull' })
    expect(names(gull)).toEqual(['Gull'])
    expect(followWith.label(project, { ...at, thing: 't_gull' })).toBe('follow Gull with the view')
    // Switched off, not taken away: its settings are there when it is chosen again.
    const crab = followWith.run(gull, { ...at, thing: 't_crab' })
    expect(names(crab)).toEqual(['Crab'])
    expect(thingOf(crab, 't_crab').traits).toEqual([
      { type: 'cameraTarget', on: true, settings: { lookAhead: 9 } },
    ])
    expect(names(followWith.run(crab, { ...at, thing: 't_splash' }))).toEqual(['Splash'])
    expect(names(followWith.run(crab, { ...at, thing: null }))).toEqual([])
    expect(followWith.label(project, { ...at, thing: null })).toBe('let the view rest')
  })
  test('what a Copy says of its own does not go against the choice, and other traits of it stay', () => {
    const { project, scene } = shore({ t_crab: {} })
    put(scene, 't_crab', { traits: { cameraTarget: { on: false }, solid: { on: false } } })
    const next = followWith.run(project, { scene: scene.id, thing: 't_crab' })
    expect(names(next)).toEqual(['Crab'])
    expect(next.scenes[0]?.copies.find(({ thing }) => thing === 't_crab')?.traits).toEqual({
      solid: { on: false },
    })
  })
  test('a Thing that is followed only elsewhere is left alone', () => {
    const { project, scene } = shore({ t_crab: {} })
    scene.copies = scene.copies.filter(({ thing }) => thing !== 't_crab')
    const next = followWith.run(project, { scene: scene.id, thing: 't_gull' })
    expect(thingOf(next, 't_crab').traits[0]?.on).toBe(true)
  })
  test('pictures that stand here can be chosen, and words only if they are followed', () => {
    const { project, scene } = shore()
    thingOf(project, 't_gull').kind = 'text'
    scene.copies = scene.copies.filter(({ thing }) => thing !== 't_shield')
    const { now, all } = followable(project, scene.id)
    expect(now).toEqual([])
    expect(all.map(({ name }) => name)).toEqual(['Bubble', 'Crab', 'Splash'])
    const next = followWith.run(project, { scene: scene.id, thing: 't_gull' })
    expect(followable(next, scene.id).all.map(({ name }) => name)).toContain('Gull')
  })
})
test('moving the view', () => {
  const { project, scene } = shore()
  const next = moveView.run(project, { scene: scene.id, x: 5, y: 6 })
  expect(next.scenes[0]?.cameraStart).toEqual({ x: 5, y: 6 })
  expect(moveView.label(project, { scene: scene.id, x: 5, y: 6 })).toBe(
    `move the start of the view in ${scene.name}`,
  )
})
