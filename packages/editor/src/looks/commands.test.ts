import { type Asset, type Frame, type Look, type ProjectDoc, validate } from '@knockabout/model'
import { describe, expect, it } from 'vitest'
import { beach } from '../../../model/src/testing.ts'
import { frameAt as shownAt } from '../../../runtime/src/presenter/render/frames.ts'
import { createBench } from '../state/index.ts'
import { addThing, THINGS_COMMANDS } from '../things/commands.ts'
import { LOOK_COMMANDS } from './all-commands.ts'
import {
  addFrames,
  deleteFrame,
  framesOf,
  holdFrame,
  lookOf,
  moveFrame,
  putPicture,
  resizeLook,
} from './commands.ts'
import { newDrawing } from './new-drawing.ts'
import { orderOf } from './order.ts'
import { blank, type Raster, Stroke } from './raster.ts'
import { createRasters, keyOf } from './rasters.ts'
import { resizeAll } from './resize.ts'
import { movedPart } from './shape.ts'
import { starterToReplace, useInstead } from './stand-in.ts'
import { walkAlways, walkOf, walkOnly, walkRules } from './walk-rules.ts'

const FLAT = { kind: 'flat', tile: { width: 32, height: 32 } } as const
let shas = 0
const keep = async () => (++shas).toString(16).padStart(64, '0')
async function open() {
  const bench = createBench({ project: beach(), commands: { things: THINGS_COMMANDS, looks: LOOK_COMMANDS } })
  const { asset, ...thing } = await newDrawing({ thing: 'Hero', author: 'Me' }, 'smooth', FLAT, keep)
  bench.project.run(addThing, { thing, assets: [asset] })
  const look = thing.looks[0]?.id as string
  const now = () => bench.project.get().committed
  const frames = () => framesOf(lookOf(now(), look), 0)
  const at = { look, facing: 0 }
  return { bench, thing, asset, look, now, frames, at, first: frames()[0] as Frame }
}
const other = (from: Asset, n: number): Asset => ({
  ...from,
  id: `a_other${n}`,
  file: `assets/${String(n).repeat(64)}.png`,
})

describe('frames', () => {
  it('adds, moves, holds and deletes, and drops only files that nobody shows', async () => {
    const { bench, frames, at, first, asset, now } = await open()
    const { project } = bench
    project.run(addFrames, { in: at, to: 1, frames: [first] })
    const two = other(asset, 2)
    project.run(addFrames, { in: at, to: 2, frames: [{ ...first, image: two.id }], assets: [two] })
    expect(frames().map(({ image }) => image)).toEqual([asset.id, asset.id, two.id])
    project.run(moveFrame, { in: at, from: 2, to: 0 })
    expect(frames().map(({ image }) => image)).toEqual([two.id, asset.id, asset.id])
    project.run(holdFrame, { in: at, frame: 0, hold: 3 })
    expect(frames()[0]?.hold).toBe(3)
    project.run(holdFrame, { in: at, frame: 0, hold: 1 })
    expect(frames()[0]).not.toHaveProperty('hold')
    project.run(deleteFrame, { in: at, frame: 2 })
    expect(now().assets.some(({ id }) => id === asset.id)).toBe(true)
    project.run(deleteFrame, { in: at, frame: 0 })
    expect(now().assets.some(({ id }) => id === two.id)).toBe(false)
    expect(project.run(deleteFrame, { in: at, frame: 0 })).toBe('unchanged')
    expect(frames()).toHaveLength(1)
    expect(validate(now()).ok).toBe(true)
  })
  it('stops at 64', async () => {
    const { bench, frames, at, first } = await open()
    bench.project.run(addFrames, { in: at, to: 1, frames: Array.from({ length: 63 }, () => first) })
    expect(frames()).toHaveLength(64)
    expect(bench.project.run(addFrames, { in: at, to: 1, frames: [first] })).toBe('unchanged')
  })
  it('runs in the small picture as in the game', () => {
    const frames = [{ hold: 2 }, {}, { hold: 3 }, {}].map((each, i) => ({
      image: String(i),
      x: 0,
      y: 0,
      w: 1,
      h: 1,
      ...each,
    }))
    for (const repeats of ['loop', 'backAndForth'] as const) {
      const order = orderOf(frames, repeats)
      for (let beat = 0; beat < 40; beat++)
        expect(String(order[beat % order.length])).toBe(shownAt(frames, { fps: 10, repeats }, beat * 6).image)
    }
    expect(orderOf(frames.slice(0, 2), 'once').slice(0, 3)).toEqual([0, 0, 1])
  })
})

describe('other paper', () => {
  it('changes every frame at once, and what is drawn stays where it is in the game', async () => {
    const { bench, look, now, frames, at, first, asset } = await open()
    const two = other(asset, 3)
    bench.project.run(addFrames, {
      in: at,
      to: 1,
      frames: [{ ...first, image: two.id, hold: 2 }],
      assets: [two],
    })
    const drawn = new Stroke(blank(256, 256), [1, 2, 3], false)
    drawn.block({ x: 100, y: 60, w: 20, h: 40 })
    const rasters = createRasters(async () => drawn.result)
    const own = { anchor: { x: 28, y: 25 }, shape: { kind: 'circle', x: 1, y: 2, r: 5 } } as const
    bench.project.run(LOOK_COMMANDS.find(({ id }) => id === 'looks.setShape')!, { look, set: own })
    expect(await resizeAll({ bench, rasters, keep }, { look }, { width: 100, height: 40 }, FLAT)).toBe(true)
    expect(frames().map(({ w, h, hold }) => [w, h, hold])).toEqual([
      [400, 160, undefined],
      [400, 160, 2],
    ])
    const after = lookOf(now(), look) as Look
    expect(after.shape).toEqual(own.shape)
    expect(after.anchor).toEqual({ x: 28 + 18, y: 25 - 12 })
    const shown = rasters.get(keyOf(now(), frames()[0]) as string) as Raster
    // The block was at the anchor less 3 units across and 10 up, and still is.
    expect(shown.data[((13 * 4 - 40) * 400 + (46 * 4 - 12)) * 4 + 3]).toBe(255)
    expect(shown.data[((13 * 4 - 41) * 400 + (46 * 4 - 12)) * 4 + 3]).toBe(0)
    bench.project.undo()
    expect(frames().map(({ image }) => image)).toEqual([asset.id, two.id])
  })
  it('changes nothing if a frame cannot be read, or if something else was done meanwhile', async () => {
    const { bench, look, now } = await open()
    const before = now()
    const none = createRasters(async () => null)
    expect(await resizeAll({ bench, rasters: none, keep }, { look }, { width: 9, height: 9 }, FLAT)).toBe(
      false,
    )
    const slow = createRasters(async () => {
      bench.project.run(LOOK_COMMANDS.find(({ id }) => id === 'looks.setTiming')!, { look, set: { fps: 3 } })
      return blank(256, 256)
    })
    expect(await resizeAll({ bench, rasters: slow, keep }, { look }, { width: 9, height: 9 }, FLAT)).toBe(
      false,
    )
    bench.project.undo()
    expect(now()).toBe(before)
    expect(resizeLook.run(before, { look: 'none', pictures: [], set: {} })).toBe(before)
  })
})

it('moves a part of the shape, and the anchor under a shape that stays', () => {
  const box = { shape: { kind: 'box', x: -10, y: -20, w: 20, h: 30 }, anchor: { x: 32, y: 32 } } as const
  expect(movedPart(box, 'nw', 3, 4).shape).toEqual({ kind: 'box', x: -7, y: -16, w: 17, h: 26 })
  expect(movedPart(box, 'se', 3, 4).shape).toEqual({ kind: 'box', x: -10, y: -20, w: 23, h: 34 })
  expect(movedPart(box, 'nw', 90, 90).shape).toEqual({ kind: 'box', x: 9, y: 9, w: 1, h: 1 })
  expect(movedPart(box, 'whole', 3, 4)).toEqual({ ...box, shape: { ...box.shape, x: -7, y: -16 } })
  expect(movedPart(box, 'anchor', 3, 4)).toEqual({
    shape: { ...box.shape, x: -13, y: -24 },
    anchor: { x: 35, y: 36 },
  })
  const round = { ...box, shape: { kind: 'circle', x: 0, y: 0, r: 8 } } as const
  expect(movedPart(round, 'round', -30, 9).shape).toMatchObject({ r: 1 })
})

describe('Use Pip instead of Crab', () => {
  /** The beach, with its Crab as a starter has it. */
  const start = async () => {
    const all = await open()
    const { bench } = all
    const project = structuredClone(bench.project.get().committed) as ProjectDoc
    const crab = project.things.find(({ name }) => name === 'Crab')!
    const image = framesOf(crab.looks[0], 0)[0]?.image
    const asset = project.assets.find(({ id }) => id === image)!
    Object.assign(asset, { name: 'Crab', author: 'Knockabout' })
    if (!crab.traits.some(({ type }) => type === 'topDownMover' || type === 'platformWalker'))
      crab.traits.push({ type: 'topDownMover', on: true, settings: {} })
    crab.looks.length = 1
    const scene = project.scenes.find(({ copies }) => copies.some(({ thing }) => thing === crab.id))
    const hero = project.things.find(({ name }) => name === 'Hero')!
    return { project, crab, scene, hero }
  }
  it('knows the Crab of games made before and after we said that AI makes our pictures', async () => {
    const { project, crab, scene, hero } = await start()
    const asset = project.assets.find(({ name }) => name === 'Crab')!
    for (const [author, is] of [
      ['Knockabout', true],
      ['Knockabout (made with AI)', true],
      ['Somebody', false],
    ] as const) {
      asset.author = author
      expect(starterToReplace(project, scene, hero)?.id === crab.id, author).toBe(is)
    }
  })
  it('changes the picture and the name, and keeps what it does', async () => {
    const { project, crab, scene, hero } = await start()
    expect(starterToReplace(project, scene, hero)?.id).toBe(crab.id)
    const next = useInstead.run(project, { picture: hero.id, of: crab.id })
    const now = next.things.find(({ id }) => id === crab.id)!
    expect(now.name).toBe('Hero')
    expect(now.traits).toEqual(crab.traits)
    expect(now.looks[0]?.id).toBe(crab.looks[0]?.id)
    expect(now.looks[0]?.facings).toEqual(hero.looks[0]?.facings)
    expect(next.things.some(({ id }) => id === hero.id)).toBe(false)
    expect(next.scenes).toEqual(project.scenes)
    const checked = validate(next)
    expect(checked.ok && checked.findings.filter(({ level }) => level === 'repair')).toEqual([])
    expect(useInstead.label(project, { picture: hero.id, of: crab.id })).toBe('use Hero instead of Crab')
  })
  it('stays where it was placed, and the old one goes from there', async () => {
    const { project, crab, scene, hero } = await start()
    const placed = structuredClone(project)
    const at = placed.scenes.find(({ id }) => id === scene?.id)!
    const { layer } = at.copies[0]!
    at.copies.push({ id: 'c_knight', thing: hero.id, layer, x: 77, y: 88 })
    expect(starterToReplace(placed, at, hero)?.id).toBe(crab.id)
    const next = useInstead.run(placed, { picture: hero.id, of: crab.id })
    const copies = next.scenes.find(({ id }) => id === at.id)!.copies
    expect(copies.filter(({ thing }) => thing === crab.id).map(({ id }) => id)).toEqual(['c_knight'])
    expect(copies).toHaveLength(at.copies.filter(({ thing }) => thing !== crab.id).length)
    const checked = validate(next)
    expect(checked.ok && checked.findings.filter(({ level }) => level === 'repair')).toEqual([])
  })
  it('takes its walking pictures and its rules along', async () => {
    const { project: before, crab, hero } = await start()
    const look = hero.looks[0]!
    const rules = walkRules(hero, look, 'k_walkwalkwa')
    const project = walkOnly.run(before, { look: look.id, walk: 'k_walkwalkwa', rules })
    const next = useInstead.run(project, { picture: hero.id, of: crab.id })
    expect(JSON.stringify(next)).not.toContain(hero.id)
    const now = next.things.find(({ id }) => id === crab.id)!
    expect(now.looks.map(({ name }) => name)).toEqual([crab.looks[0]!.name, 'Walk'])
    expect(walkOf(next, crab.looks[0]!.id)).toMatchObject({ walk: 'k_walkwalkwa', mayUndo: true })
    const checked = validate(next)
    expect(checked.ok && checked.findings.filter(({ level }) => level === 'repair')).toEqual([])
  })
  it('is not offered once the maker has made either of them their own', async () => {
    const { project, crab, scene, hero } = await start()
    const change = (run: (all: Awaited<ReturnType<typeof start>>) => void) => {
      const all = structuredClone({ project, crab, scene, hero })
      const p = all.project
      const same = {
        project: p,
        crab: p.things.find(({ id }) => id === crab.id)!,
        scene: p.scenes.find(({ id }) => id === scene?.id),
        hero: p.things.find(({ id }) => id === hero.id)!,
      }
      run(same)
      return starterToReplace(same.project, same.scene, same.hero)
    }
    expect(change(() => {})).not.toBeNull()
    expect(change((all) => (all.crab.name = 'Claws'))).toBeNull()
    expect(change((all) => (all.crab.traits = []))).toBeNull()
    expect(change((all) => all.hero.traits.push({ type: 'solid', on: true, settings: {} }))).toBeNull()
    expect(change((all) => (all.scene!.copies = []))).toBeNull()
    expect(
      change((all) => {
        for (const asset of all.project.assets) asset.author = 'Me'
      }),
    ).toBeNull()
  })
})

describe('only while it moves', () => {
  async function walking(scenes = 1) {
    const all = await open()
    const { bench, at, first, look, thing } = all
    const two = other(all.asset, 2)
    bench.project.run(addFrames, { in: at, to: 1, frames: [{ ...first, image: two.id }], assets: [two] })
    const before = all.now()
    const start = { ...before, scenes: before.scenes.slice(0, 1) }
    while (start.scenes.length < scenes)
      start.scenes.push({ ...start.scenes[0]!, id: `s_more${start.scenes.length}` })
    const walk = 'k_walkwalkwa'
    const rules = walkRules(thing, { id: look }, walk)
    return { ...all, start, two, walk, rules, on: walkOnly.run(start, { look, walk, rules }) }
  }
  it('makes a second Look and two rules, and both say what they do', async () => {
    const { on, look, walk, thing, two, first, start } = await walking()
    const now = on.things.find(({ id }) => id === thing.id)!
    expect(now.looks.map(({ id }) => id)).toEqual([look, walk])
    expect(framesOf(now.looks[0], 0).map(({ image }) => image)).toEqual([first.image])
    expect(framesOf(now.looks[1], 0).map(({ image }) => image)).toEqual([first.image, two.id])
    const added = on.scenes[0]!.rules.items.slice(start.scenes[0]!.rules.items.length)
    expect(added).toHaveLength(1)
    const [section] = added
    if (section?.kind !== 'section') throw new Error('No section')
    expect(section.name).toBe('Hero walks')
    expect(section.items.map(({ kind }) => kind)).toEqual(['note', 'rule', 'rule'])
    const shown = section.items.flatMap((row) =>
      row.kind === 'rule' ? [[row.when.map((when) => 'not' in when && when.not), row.do[0]?.with.look]] : [],
    )
    expect(shown).toEqual([
      [[false], walk],
      [[true], look],
    ])
    const checked = validate(on)
    expect(checked.ok && checked.findings.filter(({ level }) => level === 'repair')).toEqual([])
  })
  it('goes to the shared rules if there are several scenes', async () => {
    const { on, start, rules } = await walking(2)
    expect(on.sharedRules.items.at(-1)).toEqual(rules)
    expect(on.scenes.map(({ rules: { items } }) => items)).toEqual(
      start.scenes.map(({ rules: { items } }) => items),
    )
  })
  it('goes back to what it was, from either Look', async () => {
    const { on, start, look, walk } = await walking()
    expect(walkOf(start, look)).toBeNull()
    expect(walkOf(on, look)).toEqual(walkOf(on, walk))
    expect(walkAlways.run(on, walkOf(on, walk)!)).toEqual(start)
  })
  it('drops the picture for standing still, if it was drawn on alone', async () => {
    const { on, asset, first, look, walk, two } = await walking()
    const three = other(asset, 3)
    const drawn = putPicture.run(on, {
      ...{ at: { look, facing: 0, frame: 0 }, deed: 'draw on', asset: three },
      frame: { ...first, image: three.id },
    })
    const off = walkAlways.run(drawn, walkOf(drawn, walk)!)
    expect(off.assets.some(({ id }) => id === three.id)).toBe(false)
    expect(off.assets.some(({ id }) => id === two.id)).toBe(true)
  })
  it('leaves rules that somebody changed, or that another rule needs', async () => {
    const { on, walk, thing } = await walking()
    const change = (run: (project: ProjectDoc) => void) => {
      const next = structuredClone(on)
      run(next)
      const found = walkOf(next, walk)
      if (found && !found.mayUndo) expect(walkAlways.run(next, found)).toBe(next)
      return found?.mayUndo
    }
    const rows = (project: ProjectDoc) => {
      const section = project.scenes[0]!.rules.items.at(-1)!
      if (section.kind !== 'section') throw new Error('No section')
      return section
    }
    expect(change(() => {})).toBe(true)
    // Another name, or folded: it still says the same.
    expect(change((p) => Object.assign(rows(p), { name: 'Legs', collapsed: true }))).toBe(true)
    expect(change((p) => rows(p).items.push(structuredClone(rows(p).items[1]!)))).toBe(false)
    expect(change((p) => Object.assign(rows(p).items[1]!, { off: true }))).toBe(false)
    expect(
      change((p) => {
        const rule = walkRules(thing, { id: walk }, walk).items[1]!
        if (rule.kind === 'rule') rule.when = []
        p.scenes[0]!.rules.items.push(rule)
      }),
    ).toBe(false)
  })
})
