import { newId, newProject, type ProjectDoc } from '@knockabout/model'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { createCover } from './cover.ts'

const png = (n: number) => new Uint8Array([n])
function rig({
  drawn = false,
  draw,
}: {
  drawn?: boolean
  draw?: () => Promise<Uint8Array<ArrayBuffer>>
} = {}) {
  let project: ProjectDoc = newProject(newId('project', Math.random), 'Crab')
  const listeners = new Set<() => void>()
  const kept: Uint8Array[] = []
  const drew: ProjectDoc[] = []
  const old: ProjectDoc[] = []
  const cover = createCover({
    project: () => project,
    subscribe(changed) {
      listeners.add(changed)
      return () => listeners.delete(changed)
    },
    async draw(now) {
      drew.push(now)
      return draw ? draw() : png(drew.length)
    },
    async keep(picture) {
      kept.push(picture)
    },
    outdated: () => old.push(project),
    drawn: drawn ? project : null,
  })
  const change = () => {
    project = { ...project }
    for (const listener of listeners) listener()
  }
  return { cover, change, kept, drew, old, listeners, now: () => project }
}
beforeEach(() => {
  vi.useFakeTimers()
})
afterEach(() => {
  vi.useRealTimers()
})

test('a game without a picture gets one when nobody is busy, and one that has it does not', async () => {
  const [bare, had] = [rig(), rig({ drawn: true })]
  await vi.advanceTimersByTimeAsync(2900)
  expect(bare.drew).toHaveLength(0)
  await vi.advanceTimersByTimeAsync(200)
  expect(bare.kept).toHaveLength(1)
  await vi.advanceTimersByTimeAsync(200_000)
  expect(bare.drew).toHaveLength(1)
  expect(had.drew).toHaveLength(0)
})
test('while the maker works it waits, and then draws at most once a minute', async () => {
  const { change, drew, now } = rig({ drawn: true })
  for (let i = 0; i < 10; i++) {
    change()
    await vi.advanceTimersByTimeAsync(1000)
  }
  expect(drew).toHaveLength(0)
  await vi.advanceTimersByTimeAsync(2100)
  expect(drew).toHaveLength(1)
  change()
  await vi.advanceTimersByTimeAsync(50_000)
  expect(drew).toHaveLength(1)
  await vi.advanceTimersByTimeAsync(10_000)
  expect(drew).toEqual([expect.anything(), now()])
})
test('a game that is playing is left alone', async () => {
  const { cover, change, drew } = rig({ drawn: true })
  cover.rest(true)
  change()
  await vi.advanceTimersByTimeAsync(100_000)
  expect(drew).toHaveLength(0)
  cover.rest(false)
  await vi.advanceTimersByTimeAsync(3000)
  expect(drew).toHaveLength(1)
})
test('leaving draws the newest game, also when an older one is being drawn', async () => {
  const { cover, change, drew, old, now } = rig()
  void cover.refresh()
  change()
  await cover.finish()
  expect(drew.at(-1)).toBe(now())
  expect(old).toHaveLength(1)
  expect(drew).toHaveLength(2)
  await cover.finish()
  expect(drew).toHaveLength(2)
})
test('leaving does not wait for a slow drawing, nor for a failed one', async () => {
  const slow = rig({ draw: () => new Promise(() => {}) })
  let left = false
  void slow.cover.finish().then(() => {
    left = true
  })
  await vi.advanceTimersByTimeAsync(499)
  expect(left).toBe(false)
  await vi.advanceTimersByTimeAsync(1)
  expect(left).toBe(true)
  const warned = vi.spyOn(console, 'warn').mockImplementation(() => {})
  const bad = rig({ draw: () => Promise.reject(new Error('no canvas')) })
  await bad.cover.finish()
  expect(warned).toHaveBeenCalledOnce()
  expect(bad.kept).toHaveLength(0)
  await vi.advanceTimersByTimeAsync(200_000)
  expect(bad.drew).toHaveLength(1)
})
test('it says once that the picture is an old one', async () => {
  const { change, old, drew } = rig({ drawn: true })
  change()
  change()
  expect(old).toHaveLength(1)
  await vi.advanceTimersByTimeAsync(3000)
  expect(drew).toHaveLength(1)
  change()
  expect(old).toHaveLength(2)
})
test('nothing is drawn after it is let go', async () => {
  const { cover, change, drew, listeners } = rig()
  cover.dispose()
  change()
  await vi.advanceTimersByTimeAsync(100_000)
  expect(drew).toHaveLength(0)
  expect(listeners.size).toBe(0)
})
