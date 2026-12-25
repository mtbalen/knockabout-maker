import { type Asset, type Scene, type Thing, validate } from '@knockabout/model'
import { createRuntime } from '@knockabout/runtime'
import { describe, expect, test } from 'vitest'
import { act, beach, rule, when } from '../../../model/src/testing.ts'
import { walkOf, walkRules } from '../looks/walk-rules.ts'
import { factsOf, sizeWords } from '../shell/sample-facts.ts'
import { createBench } from '../state/index.ts'
import { addThing, THINGS_COMMANDS } from './commands.ts'
import { type Drawing, drawingFor, PICTURES } from './drawings.ts'
import { HARBOUR } from './harbour.ts'
import { DRAWING_DENSITY, type Made, SMALL, thingOfReady } from './make.ts'

/** As if a browser had drawn it, with the whole of its first frame filled. */
const madeOf = ({ name, width, height, sheet }: Drawing): Made => {
  const [w, h] = [width * DRAWING_DENSITY, height * DRAWING_DENSITY]
  const frames = sheet?.looks.reduce((sum, look) => sum + look.frames, 0) ?? 1
  const asset: Asset = {
    ...{ id: 'a_new', name, kind: 'image', file: `assets/${'0'.repeat(64)}.png`, bytes: 9 },
    ...{
      width: w * frames,
      height: h,
      author: 'Knockabout (made with AI)',
      sourceUrl: '',
      licence: 'CC0-1.0',
      origin: 'drawn',
    },
  }
  return { asset, width: w, height: h, solid: { x: 0, y: 0, w, h } }
}
const smooth = () => ({ ...beach(), picture: 'smooth' as const })
const views = [
  { kind: 'flat', tile: { width: 32, height: 32 } },
  { kind: 'isometric', tile: { width: 64, height: 32 } },
] as const
const picture = (name: string) => PICTURES.find((each) => each.name === name) as Drawing

describe('ready-made pictures', () => {
  test('seventy-four, each with a name of its own that is quick to type, a group, and other words', () => {
    expect(PICTURES).toHaveLength(74)
    expect(new Set(PICTURES.map(({ name }) => name)).size).toBe(74)
    for (const { name, group, words } of PICTURES) {
      expect(name).toMatch(/^[A-Z][a-z]{2,7}$/)
      expect(group).toBeTruthy()
      expect(words).toBeTruthy()
    }
    // A group is in one piece.
    const groups = PICTURES.map(({ group }) => group)
    expect(groups.filter((group, i) => group !== groups[i - 1])).toHaveLength(7)
  })
  for (const view of views)
    test(`each makes a Thing that the model has nothing against: ${view.kind}`, () => {
      const known = validate(smooth()).findings.length
      for (const drawing of PICTURES) {
        const made = madeOf(drawingFor(drawing, view.kind))
        const thing = thingOfReady(`New ${drawing.name}`, drawing, made, view)
        const { project } = createBench({ project: smooth(), commands: { things: THINGS_COMMANDS } })
        const [stand, walk] = thing.looks
        const rules = drawing.walks && stand && walk ? walkRules(thing, stand, walk.id) : undefined
        expect(project.run(addThing, { thing, assets: [made.asset], rules })).toBe('changed')
        const now = project.get().project
        // That it is not placed yet is said of its rules, and rightly.
        const found = validate(now)
          .findings.slice(known)
          .filter(({ code }) => code !== 'never-matches')
        expect(found, drawing.name).toEqual([])
        const frames = thing.looks.flatMap(({ facings }) =>
          facings.flatMap((facing) => (facing && 'frames' in facing ? facing.frames : [])),
        )
        // One beside the other, and together the whole picture.
        expect(frames.map(({ x }) => x)).toEqual(frames.map(({ w }, i) => i * w))
        expect(frames.reduce((sum, { w }) => sum + w, 0)).toBe(made.asset.width)
        // The Look editor knows the pair as its own, so "Only while it moves" is ticked and can be taken back.
        if (walk && drawing.walks) expect(walkOf(now, walk.id)).toMatchObject({ mayUndo: true })
      }
    })
  test('a Thing of before keeps its size when the same picture is added again, smaller', () => {
    const { project } = createBench({ project: smooth(), commands: { things: THINGS_COMMANDS } })
    const star = picture('Star')
    const made = madeOf(star)
    // As it was made until the pictures got one scale.
    const old = thingOfReady('Star', { ...star, part: 1 }, made, views[0])
    project.run(addThing, { thing: old, assets: [made.asset] })
    const was = structuredClone(project.get().project.things.find(({ id }) => id === old.id))
    const now = thingOfReady('Star 2', star, made, views[0])
    project.run(addThing, { thing: now })
    const { things } = project.get().project
    expect(things.find(({ id }) => id === old.id)).toEqual(was)
    expect(old.looks[0]?.density).toBe(4)
    expect(things.find(({ id }) => id === now.id)?.looks[0]?.density).toBe(8)
  })
  test('those who walk have a body narrower than what they carry, on the same feet as their picture', () => {
    const walkers = PICTURES.filter(({ walks }) => walks)
    expect(walkers.map(({ name }) => name)).toEqual([
      ...['Fisher', 'Porter', 'Cat', 'Gull', 'Knight', 'Robot', 'Snail', 'Dragon', 'Slime', 'Spider'],
    ])
    for (const drawing of walkers) {
      const { looks } = thingOfReady('It', drawing, madeOf(drawing), views[0])
      expect(
        looks.map(({ name, facings }) => [
          name,
          facings.flatMap((f) => (f && 'frames' in f ? [f.frames.length] : [])),
        ]),
      ).toEqual([
        ['Usual', [1]],
        ['Walk', [HARBOUR.some(({ name }) => name === drawing.name) ? 4 : 2]],
      ])
      const { anchor, shape } = looks[0]!
      if (shape.kind !== 'box') throw new Error(shape.kind)
      // The slime, the spider and the snail are nothing but body.
      const share = ['Slime', 'Spider', 'Snail'].includes(drawing.name) ? 0.7 : 0.5
      const part = drawing.part ?? 1
      expect(shape.w, drawing.name).toBeLessThan(drawing.width * part * share)
      expect(anchor.x + shape.x).toBeGreaterThanOrEqual(0)
      expect(anchor.y + shape.y + shape.h).toBeLessThanOrEqual(drawing.height * part + 1)
      expect(anchor.y + shape.y + shape.h).toBeGreaterThan(drawing.height * part * 0.85)
    }
  })
  test.each([
    ['Door', 'Shut', 'Open'],
    ['Chest', 'Shut', 'Open'],
    ['Switch', 'Off', 'On'],
    ['Spring', 'Up', 'Pressed'],
  ])('a %s is %s first, and has a Look %s', (name, ...looks) => {
    const { looks: made } = thingOfReady(name, picture(name), madeOf(picture(name)), views[0])
    expect(made.map((look) => look.name)).toEqual(looks)
  })
  test('blocks stop those who walk and fill their square, and a bridge is jumped onto from below', () => {
    const readyIn = (name: string, view: (typeof views)[number]) => {
      const drawing = picture(name)
      return thingOfReady(name, drawing, madeOf(drawingFor(drawing, view.kind)), view)
    }
    const traits = (name: string, view: (typeof views)[number]) =>
      readyIn(name, view).traits.map(({ type, on }) => [type, on])
    for (const name of ['Stone', 'Grass']) {
      expect([traits(name, views[0]), traits(name, views[1])]).toEqual([[['solid', true]], [['solid', true]]])
      expect([picture(name).width, picture(name).height]).toEqual([32, 32])
      expect(readyIn(name, views[0]).looks[0]?.shape).toMatchObject({ kind: 'box', w: 32, h: 32 })
      expect(readyIn(name, views[1]).looks[0]?.solidHeight).toBe(32)
    }
    // An isometric scene has no ledges.
    expect([traits('Bridge', views[0]), traits('Bridge', views[1])]).toEqual([[['oneWayLedge', true]], []])
    const bridge = readyIn('Bridge', views[0]).looks[0]
    expect(bridge?.shape).toMatchObject({ kind: 'box', w: 64, h: 9 })
    expect(PICTURES.filter(({ trait }) => trait).map(({ name }) => name)).toEqual([
      ...['Crate', 'Door', 'Chest', 'Barrel', 'Bench', 'Stone', 'Grass', 'Bridge'],
    ])
  })
  describe.each(views)('in a game, $kind', (view) => {
    /** How far along somebody is who has walked for two seconds, from 100 px before it. */
    const walked = async (name: string, touched?: 'opens') => {
      const make = (drawing: Drawing) =>
        thingOfReady(drawing.name, drawing, madeOf(drawingFor(drawing, view.kind)), view)
      const project = smooth()
      const [scene] = project.scenes as [Scene]
      const [fire] = project.controls
      const [inTheWay, walker] = [make(picture(name)), make(picture('Fisher'))]
      walker.traits.push({ type: 'topDownMover', on: true, settings: {} })
      const layer = scene.layers[0]!.id
      const copy = (id: string, thing: Thing, x: number, y: number) => ({
        ...{ id, thing: thing.id, x, y, z: 0, layer },
      })
      project.things = [inTheWay, walker]
      project.groups = []
      project.controls = (['right', 'down'] as const).map((role) => ({
        ...fire!,
        id: `i_${role}`,
        name: role,
        role,
      }))
      project.sharedRules.items = []
      Object.assign(scene, { view, width: 640, height: 400 })
      const [a, b] = [{ ref: walker.id }, { ref: inTheWay.id }]
      const last = inTheWay.looks.at(-1)!.id
      const opens = [act('x_open', 'look.show', { look: last, who: b, start: 'unlessShown' })]
      scene.rules.items = touched ? [rule('r_open', [when('x_hit', 'copy.touches', { a, b })], opens)] : []
      scene.copies = [copy('c_it', inTheWay, 300, 200), copy('c_who', walker, 200, 200)] as Scene['copies']
      const runtime = createRuntime({ headless: true })
      await runtime.load(project, { get: async () => new Blob() })
      runtime.start({ seed: 1 })
      // On isometric ground, right and down together go along the ground's own x.
      runtime.step(120, { held: view.kind === 'flat' ? 1 : 3 })
      const [it, who] = runtime.inspect().copies
      return { x: who!.x, isOpen: inTheWay.looks.length > 1 && it!.look === last }
    }
    test('what is Solid stops who walks', async () => {
      for (const name of ['Crate', 'Door', 'Chest', 'Barrel', 'Bench'])
        expect((await walked(name)).x, name).toBeLessThan(300)
    })
    test('a door that opens when it is touched lets them through, and an open chest does not', async () => {
      const [door, chest] = [await walked('Door', 'opens'), await walked('Chest', 'opens')]
      expect([door.isOpen, chest.isOpen]).toEqual([true, true])
      expect(door.x).toBeGreaterThan(340)
      expect(chest.x).toBeLessThan(300)
    })
    test('a ladder, a lamp and a stall stop nobody', async () => {
      for (const name of ['Ladder', 'Lamp', 'Stall'])
        expect((await walked(name)).x, name).toBeGreaterThan(340)
    })
  })
  test('spikes hurt a little less than they look: their shape is narrower than the points', () => {
    const { shape } = thingOfReady('Spikes', picture('Spikes'), madeOf(picture('Spikes')), views[0]).looks[0]!
    expect(shape).toMatchObject({ kind: 'box', w: 26, h: 11 })
  })
})

test('what Home says of a finished game is counted, also inside sections', () => {
  const project = structuredClone(beach())
  const two = walkRules({ id: 't_crab', name: 'Crab' }, { id: 'k_a' }, 'k_b')
  // Two in a section of the scene, and one alone that is shared.
  project.scenes[0]!.rules.items = [two]
  const [, alone] = structuredClone(two.items)
  project.sharedRules.items = [alone!]
  const facts = factsOf(project, 'samples/beach.knock', 2_600_000)
  expect(facts.rules).toBe(3)
  expect(sizeWords({ ...facts, rules: 61 })).toBe('Large: 61 rules, 3\u00a0MB')
  expect(sizeWords({ ...facts, rules: 60, bytes: 10 })).toBe('60 rules, 1\u00a0MB')
})

test('each of our pictures is small enough to be written at once, so that a click for it never waits', () => {
  for (const drawing of PICTURES)
    for (const view of ['flat', 'isometric'] as const) {
      const { width, height } = madeOf(drawingFor(drawing, view)).asset as Asset & { kind: 'image' }
      expect((width ?? 0) * (height ?? 0), drawing.name).toBeLessThanOrEqual(SMALL)
    }
})

test('one of our figures that goes left looks to the left', () => {
  const knight = PICTURES.find(({ name }) => name === 'Knight') as Drawing
  const made = (view: Scene['view']) => thingOfReady('Knight', knight, madeOf(knight), view)
  const flat = { ...beach(), things: [made(beach().scenes[0]!.view)] }
  expect(validate(flat).findings.filter(({ message }) => /facing/.test(message))).toEqual([])
  for (const { facings } of made(beach().scenes[0]!.view).looks) {
    expect(facings).toHaveLength(8)
    expect(facings[4]).toEqual({ mirrorOf: 0 })
  }
  const crate = PICTURES.find(({ name }) => name === 'Crate') as Drawing
  expect(thingOfReady('Crate', crate, madeOf(crate), beach().scenes[0]!.view).looks[0]?.facings).toHaveLength(
    1,
  )
})
