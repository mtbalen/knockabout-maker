import type { Asset, Layer, Look, ProjectDoc, Scene, Thing } from '@knockabout/model'
import { validate } from '@knockabout/model'
import { expect, test } from 'vitest'
import { beach } from '../../../model/src/testing.ts'
import { changeScene, SHELL_COMMANDS } from '../shell/commands.ts'
import { createBench } from '../state/index.ts'
import { backdropOf, dress, SHELF_COMMANDS, setBackdrop, setMusic, spots } from './commands.ts'

const open = (project = beach()) =>
  createBench({ project, commands: { shelf: SHELF_COMMANDS, shell: SHELL_COMMANDS } }).project
const sceneOf = (project: ProjectDoc) => project.scenes[0] as Scene
const asset = (id: string, kind: Asset['kind'], origin: Asset['origin'] = 'shelf'): Asset => ({
  ...{
    id,
    name: id,
    kind,
    file: `assets/${id.slice(2).padEnd(64, '0')}.${kind === 'image' ? 'png' : 'mp3'}`,
  },
  ...{ bytes: 10, author: 'A', sourceUrl: '', licence: 'CC0-1.0', origin },
  ...(kind === 'image' ? { width: 640, height: 360 } : { seconds: 20 }),
})
const look = (id: string, name: string, image: string): Look => ({
  ...{ id, name, madeFor: 'both', fps: 8, repeats: 'loop', solidHeight: 0 },
  ...{ facings: [{ frames: [{ image, x: 0, y: 0, w: 640, h: 360 }] }], anchor: { x: 320, y: 180 } },
  shape: { kind: 'none' },
})
const ids = (project: ProjectDoc) => project.assets.map(({ id }) => id)
const good = (project: ProjectDoc) => expect(validate(project)).toMatchObject({ ok: true })

test('music: chosen, changed, none. One of ours leaves the game with it, and a file of the maker stays', () => {
  const project = open()
  const scene = sceneOf(project.get().project).id
  const now = () => project.get().project
  project.run(setMusic, { scene, asset: asset('a_0a', 'music') })
  expect(sceneOf(now()).music).toBe('a_0a')
  good(now())
  project.run(setMusic, { scene, asset: asset('a_0b', 'music', 'import') })
  expect(sceneOf(now()).music).toBe('a_0b')
  expect(ids(now())).not.toContain('a_0a')
  project.run(setMusic, { scene, asset: null })
  expect(sceneOf(now()).music).toBeUndefined()
  expect(ids(now())).toContain('a_0b')
  project.undo()
  expect(sceneOf(now()).music).toBe('a_0b')
})

const backdrop = (n: number) => {
  const assets = [asset(`a_${n}1`, 'image'), asset(`a_${n}2`, 'image')]
  const thing: Thing = {
    ...{ id: `t_back${n}`, name: `Hills ${n}`, kind: 'picture', traits: [], values: [] },
    looks: assets.map(({ id }, i) => look(`k_${n}${i}`, `Layer ${i + 1}`, id)),
  }
  const layers = [0, 0.5].map(
    (x, i): Layer => ({
      ...{ id: `l_${n}${i}`, name: `Backdrop ${i + 1}`, fixed: false, parallax: { x, y: 0 } },
      ...{ opacity: 100, visible: true, editor: { locked: true } },
    }),
  )
  return { thing, assets, layers, colour: '#123456' }
}
test('a backdrop stands behind all else, gives way to another, and leaves nothing', () => {
  const project = open()
  const before = project.get().project
  const scene = sceneOf(before).id
  const now = () => project.get().project
  project.run(setBackdrop, { scene, backdrop: backdrop(1) })
  good(now())
  expect(sceneOf(now()).layers.map(({ id }) => id)).toEqual([
    'l_10',
    'l_11',
    ...sceneOf(before).layers.map(({ id }) => id),
  ])
  expect(backdropOf(now(), sceneOf(now()))?.name).toBe('Hills 1')
  expect(sceneOf(now()).background).toBe('#123456')
  project.run(setBackdrop, { scene, backdrop: backdrop(2) })
  good(now())
  expect(backdropOf(now(), sceneOf(now()))?.name).toBe('Hills 2')
  expect(now().things.some(({ id }) => id === 't_back1')).toBe(false)
  expect(ids(now()).filter((id) => id.startsWith('a_1'))).toEqual([])
  project.run(setBackdrop, { scene, backdrop: null })
  expect({ ...now(), scenes: [{ ...sceneOf(now()), background: '' }, ...now().scenes.slice(1)] }).toEqual({
    ...before,
    scenes: [{ ...sceneOf(before), background: '' }, ...before.scenes.slice(1)],
  })
})
test('a backdrop is as wide as the view can go, also after the scene has grown', () => {
  const project = open()
  const scene = sceneOf(project.get().project).id
  const now = () => project.get().project
  project.run(setBackdrop, { scene, backdrop: backdrop(1) })
  const count = (layer: string) => sceneOf(now()).copies.filter((copy) => copy.layer === layer).length
  project.run(changeScene, { id: scene, what: 'size', set: { width: 6400 } })
  // What stays still is there once, however wide the scene is.
  expect(count('l_10')).toBe(1)
  const { at, size } = spots(now(), sceneOf(now()), { x: 0.5, y: 0 })
  expect(count('l_11')).toBe(at.length)
  const half = (640 * size) / 200
  const { width } = now().viewSize
  expect(at[0]!.x - half).toBeLessThanOrEqual(0)
  // At the right end of the scene the view shows what is up to here.
  expect(at.at(-1)!.x + half).toBeGreaterThanOrEqual((6400 - width) * 0.5 + width)
  good(now())
})

test('from above it is laid out both ways, so that nobody walks past its end', () => {
  const { project } = open().get()
  const scene = { ...sceneOf(project), width: 3000, height: 2400 }
  const { width, height } = project.viewSize
  const { at, size } = spots(project, scene, { x: 0.5, y: 0.5 })
  const [w, h] = [6.4 * size, 3.6 * size]
  const covered = (x: number, y: number) =>
    at.some((one) => Math.abs(one.x - x) <= w / 2 && Math.abs(one.y - y) <= h / 2)
  for (const x of [0, (3000 - width) / 4, (3000 - width) / 2 + width])
    for (const y of [0, (2400 - height) / 4, (2400 - height) / 2 + height]) expect(covered(x, y)).toBe(true)
  expect(new Set(at.map(({ y }) => y)).size).toBeGreaterThan(1)
})
test('another picture for a Thing: Looks of the same name take each other’s place, and its rules go on', () => {
  const project = open()
  const crab = () => project.get().project.things.find(({ id }) => id === 't_crab')!
  const was = crab()
  project.run(dress, {
    thing: 't_crab',
    looks: [look('k_new1', 'Usual', 'a_01'), look('k_new2', 'Dance', 'a_02')],
    assets: [asset('a_01', 'image'), asset('a_02', 'image')],
  })
  expect(crab()).toMatchObject({ name: was.name, traits: was.traits })
  expect(crab().looks[0]).toMatchObject({ id: was.looks[0]!.id, name: 'Usual' })
  expect(crab().looks.map(({ id }) => id)).toContain('k_new2')
  good(project.get().project)
})
