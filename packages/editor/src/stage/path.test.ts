import type { ProjectDoc } from '@knockabout/model'
import { createRuntime } from '@knockabout/runtime'
import { beforeEach, describe, expect, test } from 'vitest'
import { beach } from '../../../model/src/testing.ts'
import { createBench } from '../state/index.ts'
import { THINGS_COMMANDS } from '../things/index.ts'
import { changeLayer, gridOf, STAGE_COMMANDS } from './commands.ts'
import { placed } from './geometry.ts'
import { createHand } from './hand.ts'
import { type AtEnd, crossings, placeAlong, roundOf, walkFrom, walkOn, wayOf } from './path.ts'
import { changeWalk, drawPath, usePath } from './path-commands.ts'
import { isShown, pathing, resetPathing } from './paths.ts'
import { emptyMap } from './tiles.ts'
import { resetTools, tools } from './tools.ts'

const KEYS = { shift: false, alt: false }
/** The beach at 100%, so that a point of the pane is a point of the scene, moved by the middle of both. */
function desk(change: (project: ProjectDoc) => void = () => {}) {
  const project = beach()
  change(project)
  const bench = createBench({
    project,
    commands: { stage: [...STAGE_COMMANDS], things: [...THINGS_COMMANDS] },
  })
  const said: string[] = []
  const hand = createHand({
    ...{ bench, tools, random: Math.random, pick: () => [] },
    announce: (words) => said.push(words),
    tell: (words) => said.push(words),
  })
  const scene = hand.scene().id
  hand.state.set({ size: { width: 640, height: 360 } })
  hand.look({ zoom: 1, x: 320, y: 180 })
  const of = (thing: string) => hand.scene().copies.filter((copy) => copy.thing === thing)
  const choose = (id: string) => bench.view.set({ selection: { kind: 'copies', scene, ids: [id] } })
  const click = (x: number, y: number) => {
    hand.move({ x, y }, KEYS)
    hand.down({ x, y }, KEYS, false)
    hand.up({ x, y }, KEYS)
  }
  const drag = (from: [number, number], to: [number, number]) => {
    hand.down({ x: from[0], y: from[1] }, KEYS, false)
    hand.move({ x: to[0], y: to[1] }, KEYS)
    hand.up({ x: to[0], y: to[1] }, KEYS)
  }
  const doc = () => bench.project.get().project
  const things = (id: string) => doc().things.find((thing) => thing.id === id) as ProjectDoc['things'][0]
  const way = (thing: string, i = 0) => wayOf(doc(), things(thing), of(thing)[i])
  return { bench, hand, said, scene, of, choose, click, drag, doc, things, way, paths: hand.paths }
}
beforeEach(() => {
  resetTools()
  resetPathing()
})
/** Where the first gull stands. */
const START = { x: 100, y: 100 }
const gullAt = (project: ProjectDoc) => {
  for (const scene of project.scenes)
    for (const copy of scene.copies) if (copy.thing === 't_gull') Object.assign(copy, START)
}

describe('drawing a path', () => {
  test('each click is a point and a step to undo, straight from the last one', () => {
    const { bench, click, choose, of, way, paths, hand } = desk(gullAt)
    choose(of('t_gull')[0]?.id ?? '')
    paths.start()
    // Three pixels off a level line, which is nearer than the grid.
    click(203, 103)
    click(205, 190)
    expect(way('t_gull')?.path?.points).toEqual([
      { x: 0, y: 0 },
      { x: 108, y: 0 },
      { x: 108, y: 92 },
    ])
    expect(way('t_gull')?.path?.name).toBe('Path of Gull')
    expect(bench.project.get().undo).toBe('add a point to the path of Gull')
    bench.project.undo()
    expect(way('t_gull')?.path?.points).toHaveLength(2)
    bench.project.undo()
    expect(way('t_gull')).toBeNull()
    expect(hand.scene().copies).toHaveLength(6)
  })
  test('a second click in the same place adds nothing', () => {
    const { click, choose, of, way, paths } = desk(gullAt)
    choose(of('t_gull')[0]?.id ?? '')
    paths.start()
    click(100, 100)
    expect(way('t_gull')).toBeNull()
    click(260, 100)
    click(260, 100)
    expect(way('t_gull')?.path?.points).toHaveLength(2)
  })
  test('the only Copy speaks for its Thing, and one of several for itself', () => {
    const { bench, scene, of, things, way } = desk()
    const path = (id: string) => ({ id, name: id, points: [{ x: 0, y: 0 }, { x: 64, y: 0 }] }) // biome-ignore format: short
    const [gull, first] = [of('t_gull')[0], of('t_crab')[0]]
    bench.project.run(drawPath, { scene, copy: gull?.id ?? '', path: path('h_one') })
    expect(things('t_gull').traits).toEqual([{ type: 'pathFollower', on: true, settings: { path: 'h_one' } }])
    expect(of('t_gull')[0]?.traits).toBeUndefined()
    bench.project.run(drawPath, { scene, copy: first?.id ?? '', path: path('h_two') })
    expect([way('t_crab', 0)?.path?.id, way('t_crab', 1)?.path]).toEqual(['h_two', null])
  })
  test('what moved the others goes on moving them', () => {
    const mover = { type: 'topDownMover' as const, on: true, settings: {} }
    const { bench, scene, of, things, way } = desk((project) => {
      for (const thing of project.things) thing.traits = [structuredClone(mover)]
    })
    const [first, second] = of('t_crab')
    bench.project.run(drawPath, {
      ...{ scene, copy: first?.id ?? '' },
      path: { id: 'h_one', name: 'One', points: [{ x: 0, y: 0 }] },
    })
    expect(things('t_crab').traits.map(({ type, on }) => [type, on])).toEqual([
      ['topDownMover', true],
      ['pathFollower', false],
    ])
    expect(way('t_crab', 0)?.on).toBe(true)
    expect(of('t_crab')[0]?.traits?.topDownMover).toEqual({ on: false })
    expect([way('t_crab', 1)?.on, second?.traits]).toEqual([false, undefined])
  })
  test('speed is for this Copy if its path is its own, and else for all', () => {
    const { bench, scene, of, things } = desk((project) => {
      project.paths = ['h_all', 'h_own'].map((id) => ({ id, name: id, points: [{ x: 0, y: 0 }] }))
      const crab = project.things.find(({ id }) => id === 't_crab')
      crab?.traits.push({ type: 'pathFollower', on: true, settings: { path: 'h_all' } })
    })
    const [first, second] = of('t_crab').map(({ id }) => id) as [string, string]
    const speed = (copy: string, value: number) =>
      bench.project.run(changeWalk, { scene, copy, key: 'speed', value, what: 'the speed' })
    speed(first, 40)
    expect(things('t_crab').traits[0]?.settings).toEqual({ path: 'h_all', speed: 40 })
    bench.project.run(usePath, { scene, copy: second, path: 'h_own' })
    speed(second, 90)
    expect(things('t_crab').traits[0]?.settings).toEqual({ path: 'h_all', speed: 40 })
    expect(of('t_crab')[1]?.traits?.pathFollower?.settings).toEqual({ path: 'h_own', speed: 90 })
    // Off, for this one only, and the path stays in the game.
    bench.project.run(usePath, { scene, copy: second, path: '' })
    expect(of('t_crab')[1]?.traits?.pathFollower?.settings?.path).toBe('')
    expect(bench.project.get().project.paths).toHaveLength(2)
  })
})

test('the only Copy: what moved it rests, in the Thing', () => {
  const { bench, scene, of, things } = desk((project) => {
    const gull = project.things.find(({ id }) => id === 't_gull')
    gull?.traits.push({ type: 'topDownMover', on: true, settings: {} })
  })
  const path = { id: 'h_one', name: 'One', points: [{ x: 0, y: 0 }] }
  bench.project.run(drawPath, { scene, copy: of('t_gull')[0]?.id ?? '', path })
  expect(things('t_gull').traits.map(({ type, on }) => [type, on])).toEqual([
    ['topDownMover', false],
    ['pathFollower', true],
  ])
})
test('drawing puts the brush down, Esc finishes, and a locked layer refuses', () => {
  const { hand, choose, of, click, way, paths, bench, scene } = desk(gullAt)
  tools.set({ tool: 'brush' })
  choose(of('t_gull')[0]?.id ?? '')
  paths.start()
  expect(tools.get().tool).toBe('select')
  click(200, 100)
  expect(hand.escape()).toBe(true)
  expect(pathing.get()).toMatchObject({ drawing: null, point: null })
  // The Copy stays selected: Esc took only the innermost thing.
  expect(bench.view.get().selection.kind).toBe('copies')
  paths.start()
  bench.project.run(changeLayer, {
    scene,
    id: hand.layer().id,
    what: 'lock',
    set: { editor: { locked: true } },
  })
  click(200, 200)
  expect(way('t_gull')?.path?.points).toHaveLength(2)
})
test('a path that was undone is made anew, with an id of its own', () => {
  const { bench, choose, of, click, way, paths } = desk(gullAt)
  choose(of('t_gull')[0]?.id ?? '')
  paths.start()
  click(200, 100)
  const first = way('t_gull')?.path?.id
  bench.project.undo()
  click(200, 100)
  expect(way('t_gull')?.path?.id).not.toBe(first)
})
test('of two neighbours the nearer one straightens the leg', () => {
  const { choose, of, paths } = desk(gullAt)
  choose(of('t_gull')[0]?.id ?? '')
  const now = paths.walker() as NonNullable<ReturnType<typeof paths.walker>>
  const near = [{ x: 0, y: 0 }, { x: 10, y: 10 }] // biome-ignore format: short
  expect(paths.snapped(now, { x: 7, y: 8 }, near, 8)).toEqual({ x: 10, y: 10 })
})
test('when the ghost shows the way', () => {
  const idle = { ...pathing.get(), drawing: null, point: null, shown: null }
  expect(isShown(idle, false)).toBe(false)
  expect(isShown({ ...idle, point: 1 }, false)).toBe(true)
  expect(isShown({ ...idle, point: 1, shown: false }, false)).toBe(false)
  expect(isShown({ ...idle, shown: true }, false)).toBe(true)
  // Less motion: only when it is asked.
  expect(isShown({ ...idle, point: 1 }, true)).toBe(false)
  expect(isShown({ ...idle, shown: true }, true)).toBe(true)
})

describe('changing a path', () => {
  const POINTS = [
    { x: 0, y: 0 },
    { x: 160, y: 0 },
    { x: 160, y: 96 },
  ]
  const drawn = () => {
    const it = desk((project) => {
      gullAt(project)
      project.paths = [{ id: 'h_way', name: 'Way', points: structuredClone(POINTS) }]
      const gull = project.things.find(({ id }) => id === 't_gull')
      gull?.traits.push({ type: 'pathFollower', on: true, settings: { path: 'h_way' } })
    })
    it.choose(it.of('t_gull')[0]?.id ?? '')
    return { ...it, points: () => it.way('t_gull')?.path?.points }
  }
  test('a point is dragged, and a shaking hand moves nothing', () => {
    const { drag, points, bench } = drawn()
    drag([260, 100], [262, 101])
    expect(bench.project.get().undo).toBeNull()
    expect(pathing.get().point).toBe(1)
    drag([260, 100], [300, 148])
    expect(points()?.[1]).toEqual({ x: 204, y: 44 })
  })
  test('the plus in the middle of a leg puts one in between', () => {
    const { drag, points } = drawn()
    drag([180, 100], [180, 60])
    expect(points()).toHaveLength(4)
    expect(points()?.[1]?.y).toBe(-36)
  })
  test('on a round there is a plus on the way home too', () => {
    const { bench, scene, of, hand, paths, drag, points } = drawn()
    const pluses = () => hand.pluses(paths.open() as NonNullable<ReturnType<typeof paths.open>>).length
    expect(pluses()).toBe(2)
    bench.project.run(changeWalk, {
      ...{ scene, copy: of('t_gull')[0]?.id ?? '', key: 'atEnd', value: 'loop', what: 'the end' },
    })
    expect(pluses()).toBe(3)
    drag([180, 148], [150, 180])
    expect(points()).toHaveLength(4)
    expect(points()?.[3]).toEqual({ x: 44, y: 76 })
  })
  test('the Copy takes its path along, and Delete takes a point and never the first', () => {
    const { hand, paths, points, said, of } = drawn()
    hand.nudge('right', false)
    expect(points()).toEqual(POINTS)
    paths.choose(1)
    paths.remove(1)
    expect(points()).toEqual([POINTS[0], POINTS[2]])
    paths.remove(0)
    expect(points()).toHaveLength(2)
    expect(said.at(-1)).toMatch(/The first point is where it starts/)
    expect(of('t_gull')).toHaveLength(1)
  })
  test('keys: held arrows are one step, a lifted point goes back with Esc, and the words say where it is', () => {
    const { bench, paths, points, said } = drawn()
    paths.choose(2)
    expect(said.at(-1)).toBe('Point 3 of 3, X 260, Y 196, 96 down of point 2')
    paths.nudge('right', false)
    paths.nudge('right', false)
    expect(points()?.[2]).toEqual({ x: 162, y: 96 })
    bench.project.undo()
    expect(points()?.[2]).toEqual({ x: 160, y: 96 })
    paths.lift()
    paths.nudge('left', true)
    expect(points()?.[2]).toEqual({ x: 144, y: 96 })
    paths.letGo()
    expect(points()?.[2]).toEqual({ x: 160, y: 96 })
    expect(bench.project.get().undo).toBeNull()
    paths.lift()
    paths.nudge('left', true)
    paths.lift()
    expect(points()?.[2]).toEqual({ x: 144, y: 96 })
    expect(bench.project.get().undo).toBe('move point 3 of the path of Gull')
    paths.add(2)
    expect(points()?.[3]).toEqual({ x: 208, y: 96 })
    paths.add(0)
    expect(points()?.[1]).toEqual({ x: 80, y: 0 })
  })
})

describe('the ghost goes as the engine goes', () => {
  const POINTS = [
    { x: 0, y: 0 },
    { x: 96, y: 0 },
    { x: 96, y: 50 },
    { x: 20, y: 90 },
  ]
  const cases = (['backAndForth', 'loop', 'stop'] as AtEnd[]).flatMap((atEnd) => [
    { atEnd },
    { atEnd, wait: 0.25, speed: 230 },
    { atEnd, ease: true, speed: 140 },
    { atEnd, startPosition: 40 },
  ])
  for (const settings of cases)
    test(JSON.stringify(settings), async () => {
      const project = beach()
      project.scenes = project.scenes.slice(0, 1)
      const [scene] = project.scenes as [ProjectDoc['scenes'][0]]
      scene.copies = scene.copies.filter(({ thing }) => thing === 't_gull')
      gullAt(project)
      project.paths = [{ id: 'h_way', name: 'Way', points: POINTS }]
      const gull = project.things.find(({ id }) => id === 't_gull') as ProjectDoc['things'][0]
      gull.traits = [{ type: 'pathFollower', on: true, settings: { path: 'h_way', ...settings } }]
      const runtime = createRuntime({ headless: true })
      await runtime.load(project, { get: async () => new Blob() })
      runtime.start({ seed: 1 })
      const way = wayOf(project, gull) as NonNullable<ReturnType<typeof wayOf>>
      let walk = walkFrom(POINTS, way)
      for (let i = 1; i <= 500; i++) {
        runtime.step(1)
        // In its first step a Copy is shown where it was placed.
        if (i === 1) continue
        walk = walkOn(walk, POINTS, way)
        const copy = runtime.inspect().copies.find(({ thing }) => thing === 't_gull')
        const at = placeAlong(roundOf(POINTS, way.atEnd), walk.along)
        const off = Math.hypot((copy?.x ?? 0) - START.x - at.x, (copy?.y ?? 0) - START.y - at.y)
        if (off > 0.05) throw new Error(`Step ${i}: ${off} px apart`)
      }
    })
})

describe('walls', () => {
  const walls = (change: (project: ProjectDoc) => void, height = 0) => {
    const project = beach()
    gullAt(project)
    const [scene] = project.scenes as [ProjectDoc['scenes'][0]]
    scene.copies = scene.copies.filter(({ thing }) => thing === 't_gull' || thing === 't_shield')
    const [gull, shield] = ['t_gull', 't_shield'].map((id) => scene.copies.find(({ thing }) => thing === id))
    if (!gull || !shield) throw new Error('They are gone')
    Object.assign(shield, { x: 180, y: 100, height })
    project.things.find(({ id }) => id === 't_shield')?.traits.push({ type: 'solid', on: true, settings: {} })
    change(project)
    const it = placed(project, scene, gull, project.things.find(({ id }) => id === 't_gull')) // biome-ignore format: short
    const points = [{ x: 0, y: 0 }, { x: 0, y: 64 }, { x: 160, y: 64 }, { x: 160, y: 0 }] // biome-ignore format: short
    return crossings(project, scene, it, points, 'loop')
  }
  test('says which leg goes through what, the one home included', () => {
    expect(walls(() => {})).toEqual([{ leg: 4, to: 1, what: 'Shield' }])
    // Off is not solid.
    const off = (project: ProjectDoc) => {
      const shield = project.things.find(({ id }) => id === 't_shield')
      if (shield) shield.traits = [{ type: 'solid', on: false, settings: {} }]
    }
    expect(walls(off)).toEqual([])
  })
  test('what is on the screen does not meet what is in the scene', () => {
    const apart = (project: ProjectDoc) => {
      const [scene] = project.scenes
      const [main] = scene?.layers ?? []
      if (!scene || !main) return
      scene.layers.push({ ...main, id: 'l_screen', name: 'Screen', fixed: true })
      const shield = scene.copies.find(({ thing }) => thing === 't_shield')
      if (shield) shield.layer = 'l_screen'
    }
    expect(walls(apart)).toEqual([])
  })
  test('blocks', () => {
    const block = (at: number) => (project: ProjectDoc) => {
      const [scene] = project.scenes
      const [main] = scene?.layers ?? []
      const shield = scene?.copies.find(({ thing }) => thing === 't_shield')
      if (!scene || !main || !shield) return
      scene.view = { kind: 'isometric', tile: { width: 32, height: 32 } }
      shield.x = 600
      const tile = { shape: 'full', height: 32 }
      project.tilesets = [
        { id: 's_set', view: 'isometric', tiles: [tile] },
      ] as unknown as ProjectDoc['tilesets']
      main.tiles = { ...emptyMap('s_set', gridOf(scene)), blocks: [[8, 3, at, 1]] }
    }
    expect(walls(block(0)).map(({ what }) => what)).toContain('blocks')
    expect(walls(block(64))).toEqual([])
  })
  test('over or under it there is no wall, but only where there is height', () => {
    const iso = (project: ProjectDoc) => {
      for (const scene of project.scenes) scene.view = { kind: 'isometric', tile: { width: 32, height: 32 } }
    }
    expect(walls(iso)).toHaveLength(1)
    expect(walls(iso, 16)).toEqual([])
    expect(walls(() => {}, 16)).toHaveLength(1)
  })
})
