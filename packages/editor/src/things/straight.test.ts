import { type ProjectDoc, type SettingData, type Thing, validate } from '@knockabout/model'
import { describe, expect, it } from 'vitest'
import { beach } from '../../../model/src/testing.ts'
import { createBench } from '../state/index.ts'

import { dropStraight, setCopyStraight, setStraight, setTrait, THINGS_COMMANDS } from './commands.ts'
import { type Edge, ofCopy, partsOf, straightOf } from './straight.ts'

function start(change: (project: ProjectDoc) => void = () => {}) {
  const project = structuredClone(beach()) as ProjectDoc
  change(project)
  const bench = createBench({ project, commands: { things: [...THINGS_COMMANDS] } }).project
  const thing = () => bench.get().project.things.find(({ id }) => id === 't_crab') as Thing
  const scene = project.scenes.find(({ copies }) => copies.some((copy) => copy.thing === 't_crab'))!
  const copies = () =>
    bench
      .get()
      .project.scenes.find(({ id }) => id === scene.id)!
      .copies.filter((copy) => copy.thing === 't_crab')
  const types = () => thing().traits.map(({ type, on }) => (on ? type : `${type} off`))
  return { bench, thing, copies, types, scene: scene.id }
}
/** The picture of the Crab becomes another one of ours. */
const drawnAs =
  (name: string, author = 'Knockabout (made with AI)') =>
  (project: ProjectDoc) => {
    const crab = project.things.find(({ id }) => id === 't_crab')!
    const facing = crab.looks[0]!.facings[0]!
    const image = 'frames' in facing ? facing.frames[0]!.image : ''
    crab.looks[0]!.facings = [facing]
    Object.assign(project.assets.find(({ id }) => id === image)!, { name, author })
  }

describe('straight on', () => {
  it('reads as one thing at each edge, and a change of the edge is one step', () => {
    const { bench, thing, types } = start()
    const before = bench.get().project
    bench.run(setStraight, { id: 't_crab', set: { direction: 180, on: true } })
    expect(straightOf(thing())).toEqual({ direction: 180, speed: 100, edge: 'again', on: true })
    expect(types()).toEqual(['projectile', 'screenWrap'])
    for (const [edge, wanted] of [
      ['back', ['bouncer']],
      ['gone', ['projectile']],
      ['again', ['projectile', 'screenWrap']],
      ['gone', ['projectile']],
      ['back', ['bouncer']],
      ['again', ['projectile', 'screenWrap']],
    ] as [Edge, string[]][]) {
      bench.run(setStraight, { id: 't_crab', set: { edge } })
      expect(types()).toEqual(wanted)
      expect([...partsOf(thing())]).toEqual(wanted)
      expect(straightOf(thing())).toEqual({ direction: 180, speed: 100, edge, on: true })
      const checked = validate(bench.get().project)
      expect(checked.ok && checked.findings.filter(({ level }) => level === 'repair')).toEqual([])
    }
    for (let i = 0; i < 7; i++) bench.undo()
    expect(bench.get().project).toEqual(before)
  })
  it('never ends by time, goes through Solids, and a Bouncer keeps its line', () => {
    const { bench, thing } = start()
    bench.run(setStraight, { id: 't_crab', set: { direction: 0, on: true } })
    expect(thing().traits[0]?.settings).toMatchObject({ direction: 0, lifetime: 0, onSolid: 'passThrough' })
    bench.run(setStraight, { id: 't_crab', set: { edge: 'back' } })
    expect(thing().traits[0]?.settings).toMatchObject({ startAngle: 0, avoidFlatAngles: false })
  })
  it('is no longer one thing once a hand has made something else of it', () => {
    for (const [key, value] of [
      ['lifetime', 3],
      ['gravity', 100],
      ['direction', 'angle'],
      ['onSolid', 'stop'],
    ] as [string, SettingData][]) {
      const { bench, thing } = start()
      bench.run(setStraight, { id: 't_crab', set: { direction: 0, on: true } })
      bench.run(setTrait, { id: 't_crab', type: 'projectile', key, value })
      expect(straightOf(thing()), key).toBeNull()
      expect(partsOf(thing()).size, key).toBe(0)
    }
    const { bench, thing } = start()
    bench.run(setStraight, { id: 't_crab', set: { direction: 0, on: true } })
    bench.run(setTrait, { id: 't_crab', type: 'screenWrap', key: 'direction', value: 'upDown' })
    expect(straightOf(thing())).toBeNull()
  })
  it('turns other ways of moving off, goes off and on as one, and goes away as one', () => {
    const { bench, types, thing } = start((project) => {
      const crab = project.things.find(({ id }) => id === 't_crab')!
      crab.traits = [
        { type: 'solid', on: true, settings: {} },
        { type: 'topDownMover', on: true, settings: {} },
      ]
    })
    bench.run(setStraight, { id: 't_crab', set: { direction: 0, on: true } })
    expect(types()).toEqual(['solid', 'topDownMover off', 'projectile', 'screenWrap'])
    bench.run(setStraight, { id: 't_crab', set: { on: false } })
    expect(types()).toEqual(['solid', 'topDownMover off', 'projectile off', 'screenWrap off'])
    expect(straightOf(thing())).toMatchObject({ on: false, edge: 'again' })
    bench.run(dropStraight, { id: 't_crab', types: [...partsOf(thing())] })
    expect(types()).toEqual(['solid', 'topDownMover off'])
  })
  it('lets one Copy go its own way, and keeps that when the edge changes', () => {
    const { bench, thing, copies, scene } = start((project) => {
      const at = project.scenes.find((each) => each.copies.some((copy) => copy.thing === 't_crab'))!
      const crab = at.copies.find((copy) => copy.thing === 't_crab')!
      at.copies.push({ ...crab, id: 'c_other' })
    })
    bench.run(setStraight, { id: 't_crab', set: { direction: 0, on: true } })
    bench.run(setCopyStraight, { id: 't_crab', scene, ids: ['c_other'], set: { direction: 180, speed: 60 } })
    const ways = () =>
      copies().map((copy) => [ofCopy(thing(), copy)?.direction, ofCopy(thing(), copy)?.speed])
    const wanted = copies().map(({ id }) => (id === 'c_other' ? [180, 60] : [0, 100]))
    expect(ways()).toEqual(wanted)
    for (const edge of ['back', 'gone', 'again'] as const) {
      bench.run(setStraight, { id: 't_crab', set: { edge } })
      expect(ways(), edge).toEqual(wanted)
    }
    // Back at what every one does, nothing is left of it.
    bench.run(setCopyStraight, { id: 't_crab', scene, ids: ['c_other'], set: { direction: 0, speed: 100 } })
    expect(copies().every(({ traits }) => traits === undefined)).toBe(true)
  })
})

describe('the picture looks the way it goes', () => {
  const after = (name: string, direction: number, author?: string) => {
    const { bench, copies } = start(drawnAs(name, author))
    bench.run(setStraight, { id: 't_crab', set: { direction, on: true } })
    const [{ angle, flipX }] = copies() as unknown as [{ angle?: number; flipX?: boolean }]
    return [angle, flipX]
  }
  it('turns a Car, which is seen from above', () => {
    expect(after('Car', 0)).toEqual([90, undefined])
    expect(after('Car', 270)).toEqual([undefined, undefined])
    expect(after('Car', 180)).toEqual([270, undefined])
  })
  it('flips a Snail, and does not stand it on its nose', () => {
    expect(after('Snail', 0)).toEqual([undefined, undefined])
    expect(after('Snail', 180)).toEqual([undefined, true])
    expect(after('Snail', 90)).toEqual([undefined, undefined])
    expect(after('Fish', 0)).toEqual([undefined, true])
  })
  it('leaves alone what it does not know, and who looks at the player', () => {
    expect(after('Crab', 180)).toEqual([undefined, undefined])
    expect(after('Car', 0, 'Somebody')).toEqual([undefined, undefined])
  })
})
