import { createHash } from 'node:crypto'
import { validate } from '@knockabout/model'
import { describe, expect, it } from 'vitest'
import { beach } from '../../../model/src/testing.ts'
import { createBench } from '../state/index.ts'
import { addThing, changeThing, THINGS_COMMANDS } from '../things/commands.ts'
import { LOOK_COMMANDS } from './all-commands.ts'
import { frameAt, lookOf, ownerOf, type Spot } from './commands.ts'
import { drawingsKept, openDesk } from './desk.ts'
import { newDrawing } from './new-drawing.ts'
import { blank, type Ink, isClear, type Raster, Stroke } from './raster.ts'
import { createRasters } from './rasters.ts'

const FLAT = { kind: 'flat', tile: { width: 32, height: 32 } } as const
/** A bench with a new drawing on the desk, and a store whose speed the test decides. */
async function open() {
  const bench = createBench({ project: beach(), commands: { things: THINGS_COMMANDS, looks: LOOK_COMMANDS } })
  const files = new Map<string, Uint8Array>()
  const gate = { wait: Promise.resolve(), fail: false }
  const keep = async (bytes: Uint8Array<ArrayBuffer>) => {
    await gate.wait
    if (gate.fail) throw new Error('full')
    const sha = createHash('sha256').update(bytes).digest('hex')
    files.set(sha, bytes)
    return sha
  }
  const { asset, ...thing } = await newDrawing({ thing: 'Hero', author: 'Me' }, 'smooth', FLAT, keep)
  bench.project.run(addThing, { thing, assets: [asset] })
  const at: Spot = { look: thing.looks[0]?.id as string, facing: 0, frame: 0 }
  const seen: (Raster | null)[] = []
  const told = { dropped: 0, failed: 0, reads: 0 }
  const desk = openDesk({
    ...{ bench, at, keep },
    rasters: createRasters(async (_, { w, h }) => {
      told.reads++
      return blank(w, h)
    }),
    changed: (raster) => seen.push(raster),
    dropStroke: () => told.dropped++,
    failed: () => told.failed++,
  })
  await new Promise((done) => setTimeout(done))
  const draw = (y: number, ink: Ink = [28, 22, 38]) => {
    const stroke = new Stroke(desk.raster as Raster, ink, false)
    stroke.line({ x: 60, y }, { x: 180, y }, 10)
    desk.begin()
    desk.put(stroke.result, 'draw on')
    return stroke.result
  }
  /** A store that waits until it is let go. */
  const shut = () => {
    let go = () => {}
    gate.wait = new Promise((done) => {
      go = done
    })
    return () => go()
  }
  const now = () => bench.project.get()
  const file = () => {
    const frame = frameAt(now().committed, at)
    return now().committed.assets.find(({ id }) => id === frame?.image)
  }
  return { bench, desk, at, draw, shut, now, file, files, seen, told, gate }
}

describe('from a stroke to the project', () => {
  it('makes each stroke a file and one step in Undo', async () => {
    const { bench, desk, draw, now, file, files, told, at } = await open()
    const before = now().committed.assets.length
    const empty = desk.raster
    const one = draw(50)
    await drawingsKept()
    const first = file()
    expect(now().undo).toBe('draw on Hero')
    expect(files.has(first?.file.slice(7, 71) as string)).toBe(true)
    expect(first).toMatchObject({ origin: 'drawn', author: 'Me', width: 256, height: 256 })
    const two = draw(150)
    await drawingsKept()
    expect(file()?.file).not.toBe(first?.file)
    // No old files heap up in the project.
    expect(now().committed.assets.length).toBe(before)
    expect(validate(now().committed).ok).toBe(true)
    bench.project.undo()
    expect(desk.raster).toBe(one)
    bench.project.undo()
    expect(desk.raster).toBe(empty)
    bench.project.redo()
    bench.project.redo()
    expect(desk.raster).toBe(two)
    expect(told.reads).toBe(1)
    bench.project.undo()
    bench.project.undo()
    bench.project.undo()
    expect(ownerOf(now().committed, at.look)).toBeUndefined()
    expect(desk.raster).toBeNull()
  })
  it('keeps every stroke of a quick hand, in order, though the store is slow', async () => {
    const { desk, draw, shut, bench, now } = await open()
    const go = shut()
    const all = [40, 80, 120, 160].map((y) => draw(y))
    go()
    await drawingsKept()
    expect(desk.raster).toBe(all[3])
    for (const each of [2, 1, 0]) {
      bench.project.undo()
      expect(desk.raster).toBe(all[each])
    }
    expect(now().dragging).toBe(false)
  })
  it('takes back the last stroke when Undo comes before it is stored, and only that', async () => {
    const { desk, draw, shut, bench, now } = await open()
    const go = shut()
    const one = draw(40)
    draw(80)
    expect(bench.project.undo()).toBeNull()
    await Promise.resolve()
    expect(desk.raster).toBe(one)
    go()
    await drawingsKept()
    expect(desk.raster).toBe(one)
    expect(now().undo).toBe('draw on Hero')
    bench.project.undo()
    expect(isClear(desk.raster as Raster)).toBe(true)
  })
  it('takes the name that came with a picture back together with the picture', async () => {
    const { bench, desk, now, at } = await open()
    const name = () =>
      now().committed.things.find(({ looks }) => looks.some(({ id }) => id === at.look))?.name
    const before = now().committed
    const bring = (to: string) =>
      desk.put(blank(40, 40), 'bring a picture into', { name: { from: 'Hero', to } })
    bring('Spot')
    await drawingsKept()
    expect(name()).toBe('Spot')
    bench.project.undo()
    expect(now().committed).toBe(before)
    bench.project.redo()
    expect(name()).toBe('Spot')
    // It has another name by now, so it keeps that.
    bring('Blot')
    await drawingsKept()
    expect(name()).toBe('Spot')
  })
  it('forgets a stroke that was undone while the store was at work on it', async () => {
    const { desk, draw, shut, bench, now, file } = await open()
    const before = file()
    const go = shut()
    draw(40)
    // As far as the store.
    await new Promise((done) => setTimeout(done, 50))
    bench.project.undo()
    await Promise.resolve()
    go()
    await drawingsKept()
    expect(file()).toBe(before)
    expect(isClear(desk.raster as Raster)).toBe(true)
    expect(now().undo).toBe('add Hero')
  })
  it('stores a stroke though a drag begins elsewhere after the editor has closed', async () => {
    const { desk, draw, shut, bench, file, now } = await open()
    const before = file()
    const go = shut()
    draw(40)
    desk.close()
    bench.project.drag(changeThing).cancel()
    await Promise.resolve()
    go()
    await drawingsKept()
    expect(file()).not.toBe(before)
    expect(now().undo).toBe('draw on Hero')
  })
  it('takes back a stroke in hand, and nothing older', async () => {
    const { desk, draw, bench, told } = await open()
    const one = draw(40)
    await drawingsKept()
    desk.begin()
    bench.project.undo()
    await Promise.resolve()
    expect(told.dropped).toBe(1)
    expect(desk.raster).toBe(one)
  })
  it('keeps a stroke when another edit comes in between', async () => {
    const { desk, draw, shut, bench, now, at } = await open()
    const go = shut()
    const one = draw(40)
    const id = ownerOf(now().committed, at.look)?.id as string
    bench.project.run(changeThing, { id, set: { name: 'Zed' } })
    await Promise.resolve()
    go()
    await drawingsKept()
    expect(desk.raster).toBe(one)
    expect(now().undo).toBe('draw on Zed')
  })
  it('puts the picture back and says so when it cannot be stored', async () => {
    const { desk, draw, gate, told, now, seen } = await open()
    const one = draw(40)
    await drawingsKept()
    gate.fail = true
    draw(80)
    draw(120)
    await drawingsKept()
    expect(told.failed).toBe(1)
    expect(desk.raster).toBe(one)
    expect(seen.at(-1)).toBe(one)
    expect(now().dragging).toBe(false)
    gate.fail = false
    const two = draw(160)
    await drawingsKept()
    expect(desk.raster).toBe(two)
    expect(now().undo).toBe('draw on Hero')
  })
  it('stores what is on its way after the editor has closed', async () => {
    const { desk, draw, shut, file, now } = await open()
    const go = shut()
    draw(40)
    const before = file()?.file
    desk.close()
    go()
    await drawingsKept()
    expect(file()?.file).not.toBe(before)
    expect(now().dragging).toBe(false)
  })
  it('fits the shape to the drawing, until the maker sets another', async () => {
    const { draw, now, at, bench } = await open()
    draw(128)
    await drawingsKept()
    const shape = () => lookOf(now().committed, at.look)?.shape
    // 120 pixels and two round ends of 5, at 4 to the unit, in the middle.
    expect(shape()).toMatchObject({ kind: 'box', x: -18, y: -1, w: 33, h: 3 })
    draw(30)
    await drawingsKept()
    expect(shape()).toMatchObject({ kind: 'box', h: 27 })
    const id = ownerOf(now().committed, at.look)?.id as string
    const own = { kind: 'circle', x: 0, y: 0, r: 9 } as const
    bench.project.run(THINGS_COMMANDS.find((each) => each.id === 'things.changeLook')!, {
      ...{ id, look: at.look, set: { shape: own } },
    })
    draw(220)
    await drawingsKept()
    expect(shape()).toEqual(own)
  })
})
