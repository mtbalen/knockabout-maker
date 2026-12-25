import { afterEach, expect, test, vi } from 'vitest'
import { notStored, restart } from './offline.ts'

afterEach(() => vi.unstubAllGlobals())

test('a restart asks to close the game first, and who stays because work is not stored, stays', async () => {
  const reload = vi.fn()
  vi.stubGlobal('location', { reload })
  expect(await restart(async () => false)).toBe('stays')
  expect(reload).not.toHaveBeenCalled()
  expect(await restart(async () => true)).toBe('going')
  expect(reload).toHaveBeenCalledOnce()
})

test('only games that this browser has not stored count as missing, also if it stores nothing at all', async () => {
  vi.stubGlobal('document', { baseURI: 'https://a.test/Knockabout/#/p_1' })
  const match = async (url: string) =>
    url === 'https://a.test/Knockabout/samples/here.knock' ? new Response('') : undefined
  vi.stubGlobal('caches', { match })
  const files = ['samples/here.knock', 'samples/not.knock']
  expect([...(await notStored(files))]).toEqual(['samples/not.knock'])
  vi.stubGlobal('caches', { match: () => Promise.reject(new Error('forbidden')) })
  expect((await notStored(files)).size).toBe(2)
})
