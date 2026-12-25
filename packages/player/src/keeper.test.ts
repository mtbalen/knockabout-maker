import type { ProjectDoc } from '@knockabout/model'
import { readMoment } from '@knockabout/runtime'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { beach } from '../../model/src/testing.ts'
import { keepMoments } from './keeper.ts'
import { testBed } from './testing.ts'

/** What writing takes is measured, and a busy computer must not decide these tests. */
let took = 0
beforeEach(() => {
  took = 0
  let now = 0
  vi.spyOn(performance, 'now').mockImplementation(() => {
    now += took
    return now
  })
})
afterEach(() => vi.restoreAllMocks())

/** A game that is being played. `kept` holds what the store was told: a step, or null for forgotten. */
async function play(change: (project: ProjectDoc) => void = () => {}) {
  const bed = testBed()
  const project = beach([])
  change(project)
  const report = await bed.runtime.load(project, { get: async () => new Blob() })
  expect(report.ok).toBe(true)
  const kept: (number | null)[] = []
  const page = new EventTarget()
  const store = {
    write: (text: string) => void kept.push(readMoment(text)?.snapshot.step ?? Number.NaN),
    forget: () => void kept.push(null),
  }
  const keeper = keepMoments(bed.runtime, store, page)
  const press = () => {
    bed.hold({ pointers: [{ id: 1, state: 'down', x: 5, y: 5 }] })
    bed.tick()
    bed.hold({})
  }
  return { ...bed, kept, page, keeper, press, later: () => new Promise((done) => setTimeout(done)) }
}
test('hiding the page, and leaving it, write the moment', async () => {
  const { runtime, keeper, press, tick, hide, page, kept } = await play()
  keeper.begin()
  runtime.start()
  press()
  tick(399)
  hide()
  expect(kept).toEqual([399])
  page.dispatchEvent(new Event('pagehide'))
  expect(kept).toEqual([399]) // It is there already.
  runtime.resume()
  tick(10)
  page.dispatchEvent(new Event('pagehide'))
  expect(kept).toEqual([399, 409])
})
test('nothing is written before it began, before five seconds, or for a game that nobody touched', async () => {
  const { runtime, keeper, press, tick, kept } = await play()
  const stop = () => {
    runtime.pause()
    runtime.resume()
  }
  runtime.start()
  press()
  tick(400)
  stop()
  keeper.begin()
  runtime.start()
  press()
  tick(200)
  stop()
  expect(kept).toEqual([])
  runtime.start()
  keeper.begin()
  tick(400)
  stop()
  expect(kept).toEqual([])
  press()
  stop()
  expect(kept).toEqual([400])
})
test('while it runs, once a minute, and only after the picture', async () => {
  const { runtime, keeper, press, tick, later, kept } = await play()
  keeper.begin()
  runtime.start()
  press()
  await later() // The scene has just begun, and there is nothing to keep yet.
  tick(3599)
  await later()
  expect(kept).toEqual([])
  tick()
  expect(kept).toEqual([])
  await later()
  expect(kept).toEqual([3600])
  tick(3600)
  await later()
  expect(kept).toEqual([3600, 7200])
})
test('an end forgets it, and so does a fault in the engine; the next run writes again', async () => {
  const bed = await play((project) => {
    project.sharedRules.items.push({
      ...{ kind: 'rule', id: 'r_end', when: [{ id: 'x_1', test: 'time.every', with: { seconds: 10 } }] },
      do: [{ id: 'x_2', act: 'game.end', with: { result: 'won', words: null } }],
    } as never)
  })
  const { runtime, keeper, press, tick, kept, page } = bed
  keeper.begin()
  runtime.start()
  press()
  tick(399)
  runtime.pause()
  runtime.resume()
  tick(400)
  expect(runtime.inspect().ended).not.toBeNull()
  expect(kept).toEqual([399, null])
  page.dispatchEvent(new Event('pagehide'))
  runtime.pause()
  expect(kept).toEqual([399, null])
  keeper.begin()
  runtime.start()
  press()
  tick(399)
  bed.break()
  tick()
  expect(kept.at(-1)).toBeNull()
})
test('a new scene and a change of a saved Value are written soon', async () => {
  const bed = await play((project) => {
    project.values.push({ id: 'v_kept', name: 'Kept', type: 'number', start: 0, saved: true })
    const every = (id: string, seconds: number, act: string, params: object) => ({
      ...{ kind: 'rule', id: `r_${id}`, when: [{ id: `x_${id}`, test: 'time.every', with: { seconds } }] },
      do: [{ id: `x_${id}_do`, act, with: params }],
    })
    project.sharedRules.items.push(
      every('add', 10, 'value.add', { value: { value: 'v_kept' }, amount: 1 }) as never,
      every('again', 15, 'scene.restart', {}) as never,
    )
  })
  const { runtime, keeper, press, tick, later, kept } = bed
  const changes: number[] = []
  const scenes: number[] = []
  runtime.on('savedValuesChanged', () => changes.push(runtime.inspect().step))
  runtime.on('sceneChanged', ({ step }) => scenes.push(step))
  keeper.begin()
  runtime.start()
  press()
  for (let i = 0; i < 1000; i++) {
    tick()
    await later()
  }
  const [saved] = changes
  const scene = scenes.find((step) => step > 0)
  expect(saved).toBeGreaterThan(300)
  expect(scene).toBeGreaterThan(saved as number)
  // In the event the step is not over: the keeper counts from the one before.
  expect(kept).toEqual([(saved as number) + 59, scene])
})
test('a game that is slow to write is written only when it pauses', async () => {
  const { runtime, keeper, press, tick, later, kept } = await play()
  took = 5
  keeper.begin()
  runtime.start()
  press()
  await later() // The scene has just begun.
  tick(3600)
  await later()
  // The first: nobody knew yet how long it takes.
  expect(kept).toEqual([3600])
  tick(3700)
  await later()
  expect(kept).toEqual([3600])
  runtime.pause()
  expect(kept).toEqual([3600, 7300])
})
test('a saved Value that changes all the time is still written after a second', async () => {
  const { runtime, keeper, press, tick, later, kept } = await play((project) => {
    project.values.push({ id: 'v_kept', name: 'Kept', type: 'number', start: 0, saved: true })
    project.sharedRules.items.push({
      ...{ kind: 'rule', id: 'r_add', when: [{ id: 'x_1', test: 'time.every', with: { seconds: 0.5 } }] },
      do: [{ id: 'x_2', act: 'value.add', with: { value: { value: 'v_kept' }, amount: 1 } }],
    } as never)
  })
  keeper.begin()
  runtime.start()
  press()
  for (let i = 0; i < 600; i++) {
    tick()
    await later()
  }
  expect(kept.length).toBeGreaterThan(2)
})
