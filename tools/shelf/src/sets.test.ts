import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Look } from '@knockabout/model'
import { afterEach, beforeEach, expect, test } from 'vitest'
import { drawingFor } from '../../../packages/runtime/src/sim/core/geometry.ts'
import { blank, layOver, readPng, svgProblem, writePng, writeWebp } from './pictures.ts'
import { type Json, readSet, sharedCuts } from './sets.ts'

const svg = (width: number, height: number, inside: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}">${inside}</svg>`
const dot = (x: number) => svg(40, 40, `<circle cx="${x}" cy="20" r="10" fill="#c33"/>`)
const about = { description: 'A red dot', words: 'round red', group: 'Creatures' }
const DOT = {
  id: 'dot',
  kind: 'thing',
  name: 'Dot',
  ...about,
  looks: [{ name: 'Usual', frames: ['dot.svg'] }],
}

let root = ''
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'shelf-'))
})
afterEach(() => rmSync(root, { recursive: true }))
function setOf(items: Json[], files: Record<string, string | Uint8Array>, more: Json = {}) {
  const folder = join(root, 'dots')
  mkdirSync(folder, { recursive: true })
  for (const [name, inside] of Object.entries(files)) writeFileSync(join(folder, name), inside)
  const head = {
    set: 'dots',
    title: 'Dots',
    about: 'Red',
    source: 'knockabout-art',
    style: 'drawn',
    view: 'side',
  }
  writeFileSync(join(folder, 'set.json'), JSON.stringify({ ...head, ...more, items }))
  return readSet(folder)
}

test('a Thing with a walk: one sheet, equal frames once, and a body round what is drawn', async () => {
  const walk = { name: 'Walk', fps: 6, frames: ['dot.svg', 'b.svg', 'dot.svg'] }
  const { set, wrong } = await setOf([{ ...DOT, looks: [...DOT.looks, walk], traits: ['solid'] }], {
    'dot.svg': dot(20),
    'b.svg': dot(24),
  })
  expect(wrong).toEqual([])
  const [item] = set?.items ?? []
  if (item?.kind !== 'thing') throw new Error('no Thing')
  expect(item.id).toBe('dots-dot')
  // By itself Usual would be cut to 22 units. It shows a frame of Walk, so both have the 26 that Walk needs.
  expect([item.sheet.picture.width, item.sheet.picture.height]).toEqual([26 * 4 + 26 * 4, 22 * 4])
  const [usual, walks] = item.thing.looks
  expect(usual?.shape).toEqual({ kind: 'box', x: -10, y: -10, w: 20, h: 20 })
  expect(usual?.density).toBe(4)
  const [facing] = walks?.facings ?? []
  expect(facing && 'frames' in facing && facing.frames.map(({ x }) => x)).toEqual([0, 104, 0])
  // Walk is wider only to the right, so the anchor is as far from the left as before.
  expect([usual?.anchor, walks?.anchor]).toEqual([
    { x: 11, y: 11 },
    { x: 11, y: 11 },
  ])
  expect(item.thing.traits).toEqual([{ type: 'solid', on: true, settings: {} }])
})

test('what is wrong is said, all of it, with the name of the item', async () => {
  const { wrong } = await setOf(
    [
      { ...DOT, traits: ['jumpy'], body: [0, 0, 90, 10] },
      { ...DOT, name: 'Pikachu', looks: [{ name: 'Usual', frames: ['gone.svg'] }] },
      { ...DOT, id: 'two', name: 'Two', looks: [{ name: 'Usual', frames: ['dot.svg', 'big.svg'] }] },
    ],
    { 'dot.svg': dot(20), 'big.svg': svg(50, 40, '<path d="M0 0h9v9z"/>'), 'left.svg': dot(1) },
  )
  const all = wrong.join('\n')
  for (const words of ['no trait "jumpy"', 'over the edge', 'used twice', 'Pikachu', 'gone.svg is not there'])
    expect(all).toContain(words)
  expect(all).toContain('differ in size')
  expect(all).toContain('left.svg is not named')
})

test('a drawing with text, a link or a script does not go in', () => {
  for (const inside of ['<text>Hi</text>', '<image href="a.png"/>', '<script/>', '<use href="b.svg#x"/>'])
    expect(svgProblem(svg(9, 9, inside)), inside).not.toBeNull()
  expect(svgProblem(svg(9, 9, '<g id="a"/><use href="#a"/><path fill="url(#a)"/>'))).toBeNull()
  expect(svgProblem('<svg width="9"/>')).toContain('viewBox')
})

test('tiles must fill their sheet', async () => {
  const tiles = { id: 't', kind: 'tiles', name: 'Tiles', ...about, tile: [32, 32], columns: 2, file: 't.svg' }
  const files = { 't.svg': svg(64, 32, '<rect width="64" height="32" fill="#383"/>') }
  const good = await setOf([{ ...tiles, tiles: ['full', 'open'] }], files)
  expect(good.wrong).toEqual([])
  const [item] = good.set?.items ?? []
  expect(item?.kind === 'tiles' && item.tileset.tiles.map(({ shape }) => shape)).toEqual(['full', 'open'])
  const begun = await setOf([{ ...tiles, tiles: ['full', 'open'], first: 2 }], files)
  expect(begun.set?.items[0]).toMatchObject({ first: 2 })
  expect((await setOf([{ ...tiles, tiles: ['full', 'open'], first: 3 }], files)).wrong.join()).toContain(
    '1 to 2',
  )
  expect((await setOf([{ ...tiles, tiles: ['full', 'open', 'open'] }], files)).wrong.join()).toContain(
    '64 × 64',
  )
})

test('the layer at the back of a backdrop has no holes', async () => {
  const backdrop = {
    ...{ id: 'b', kind: 'backdrop', name: 'Sky', ...about, group: 'Backdrops', size: [640, 360] },
    ...{ colour: '#112233', layers: [{ file: 'sky.svg', follows: 0 }] },
  }
  const sky = (height: number) => ({
    'sky.svg': svg(640, 360, `<rect width="640" height="${height}" fill="#123"/>`),
  })
  expect((await setOf([backdrop], sky(360))).wrong).toEqual([])
  expect((await setOf([backdrop], sky(300))).wrong.join()).toContain('see through')
})

test('the same picture gives the same bytes, and a PNG comes back as it was', async () => {
  const picture = blank(20, 10)
  for (let i = 0; i < picture.data.length; i++) picture.data[i] = i % 4 === 3 ? 255 : (i * 7) % 256
  expect(readPng(writePng(picture))).toEqual(picture)
  expect(await writeWebp(picture, true)).toEqual(await writeWebp(picture, true))
})

test('a sheet of facings, some of them mirrored, and an anchor of its own', async () => {
  const sheet = { sheet: 's.svg', columns: 2, rows: 2, order: [0, 1, { mirrorOf: 0 }, 0] }
  const looks = [
    { name: 'Usual', frames: ['dot.svg'] },
    { name: 'Walk', fps: 24, facings: sheet },
  ]
  const four = [20, 60].flatMap((x) => [20, 62].map((y) => `<circle cx="${x}" cy="${y}" r="9"/>`)).join('')
  const files = { 'dot.svg': dot(20), 's.svg': svg(80, 80, four) }
  const { set, wrong } = await setOf([{ ...DOT, looks, anchor: [20, 30] }], files)
  expect(wrong).toEqual([])
  const [item] = set?.items ?? []
  const walk = item?.kind === 'thing' ? item.thing.looks[1] : undefined
  expect(walk?.facings).toHaveLength(4)
  expect(walk?.facings[2]).toEqual({ mirrorOf: 0 })
  expect(walk?.facings[3]).toEqual(walk?.facings[0])
  // From the corner of what is left: ten units are cut off at the left and at the top.
  expect(walk?.anchor).toEqual({ x: 10, y: 20 })
  expect(walk?.shape).toEqual({ kind: 'box', x: -10, y: -20, w: 20, h: 20 })
  const bad = await setOf(
    [{ ...DOT, looks: [{ ...looks[1], facings: { ...sheet, order: [0, 1, 5, 0] } }] }],
    files,
  )
  expect(bad.wrong.join()).toContain('no row 5')
})

test('round, none, and isometric bodies', async () => {
  const shapeOf = async (body: unknown, view = 'side') => {
    const { set, wrong } = await setOf([{ ...DOT, body }], { 'dot.svg': dot(24) }, { view })
    expect(wrong).toEqual([])
    const [item] = set?.items ?? []
    return item?.kind === 'thing' ? item.thing.looks[0]?.shape : undefined
  }
  expect(await shapeOf('round')).toEqual({ kind: 'circle', x: 4, y: 0, r: 10 })
  expect(await shapeOf('none')).toEqual({ kind: 'none' })
  expect(await shapeOf('round', 'isometric')).toEqual({ kind: 'circle', x: 0, y: 0, r: 6 })
  expect(await shapeOf([10, 10, 20, 20], 'isometric')).toEqual({ kind: 'box', x: -10, y: -10, w: 20, h: 20 })
})

test('the ground that an isometric Thing stands on may be longer than wide, and is refused elsewhere', async () => {
  const read = async (item: object, view = 'isometric') =>
    setOf([{ ...DOT, ...item }], { 'dot.svg': dot(24) }, { view })
  const shapeOf = async (ground: unknown) => {
    const { set, wrong } = await read({ ground })
    expect(wrong).toEqual([])
    const [item] = set?.items ?? []
    return item?.kind === 'thing' ? item.thing.looks[0]?.shape : undefined
  }
  expect(await shapeOf([-20, -8, 40, 16])).toEqual({ kind: 'box', x: -20, y: -8, w: 40, h: 16 })
  expect(await shapeOf(9)).toEqual({ kind: 'circle', x: 0, y: 0, r: 9 })
  expect((await read({ ground: 9 }, 'side')).wrong.join()).toContain('isometric sets')
  expect((await read({ ground: 9, body: 'none' })).wrong.join()).toContain('not both')
  for (const bad of [0, -3, 'round', [1, 2, 3], [0, 0, 0, 4]])
    expect((await read({ ground: bad })).wrong.join(), JSON.stringify(bad)).toContain('radius of a circle')
})

test('a shot does not end after a few seconds, unless the set says so', async () => {
  const lifetimes = async (traits: unknown) => {
    const { set } = await setOf([{ ...DOT, traits }], { 'dot.svg': dot(20) })
    const [item] = set?.items ?? []
    return item?.kind === 'thing' && item.thing.traits.map(({ settings }) => settings.lifetime)
  }
  expect(await lifetimes(['projectile'])).toEqual([0])
  expect(await lifetimes([{ type: 'projectile', settings: { lifetime: 2 } }])).toEqual([2])
})

test('whoever walks or drives looks to the left when it goes left, but shots and balls turn with their angle', async () => {
  const facings = async (more: Json, view = 'side') => {
    const { set } = await setOf([{ ...DOT, ...more }], { 'dot.svg': dot(20) }, { view })
    const [item] = set?.items ?? []
    return item?.kind === 'thing' ? item.thing.looks[0]?.facings : undefined
  }
  const walker = await facings({ group: 'Creatures' })
  expect(walker).toHaveLength(8)
  const look = { facings: walker } as Look
  // Right, steeply down to the right, left, steeply down to the left, steeply up to the left.
  expect([0, 60, 180, 120, 240].map((way) => drawingFor(look, way)?.mirrored)).toEqual([
    ...[false, false, true, true, true],
  ])
  expect(await facings({ group: 'Pick-ups', traits: ['platformWalker'] })).toHaveLength(8)
  expect(await facings({ group: 'Pick-ups', traits: ['bouncer'] })).toHaveLength(1)
  expect(await facings({ group: 'Creatures', traits: ['projectile'] })).toHaveLength(1)
  expect(await facings({ group: 'Creatures' }, 'top')).toHaveLength(1)
})

test('Looks that share a frame are cut alike where that takes less room, and others stay as they are', () => {
  const frame = (shade: number) => ({ ...blank(20, 20), data: new Uint8Array(1600).fill(shade) })
  const [stand, step, leap] = [frame(1), frame(2), frame(3)]
  const [a, b, far] = [
    { x: 0, y: 0, w: 10, h: 10 },
    { x: 1, y: 0, w: 10, h: 10 },
    { x: 0, y: 0, w: 20, h: 20 },
  ]
  const both = { x: 0, y: 0, w: 11, h: 10 }
  expect(sharedCuts([[stand], [stand, step], [leap]], [a, b, far])).toEqual([both, both, far])
  // One wide leap that begins with standing would make all the others wide.
  expect(
    sharedCuts(
      [
        [stand, step],
        [stand, leap],
      ],
      [a, far],
    ),
  ).toEqual([a, far])
  expect(sharedCuts([[stand], [step]], [a, b])).toEqual([a, b])
})
test('one picture laid over another hides only what it covers', () => {
  const on = { width: 3, height: 1, data: new Uint8Array([0, 0, 200, 255, 0, 0, 200, 255, 0, 0, 0, 0]) }
  layOver(on, { width: 3, height: 1, data: new Uint8Array([200, 0, 0, 255, 0, 0, 0, 0, 200, 0, 0, 128]) })
  expect([...on.data]).toEqual([200, 0, 0, 255, 0, 0, 200, 255, 200, 0, 0, 128])
})
