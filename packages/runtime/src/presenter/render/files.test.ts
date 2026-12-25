import type { ProjectDoc } from '@knockabout/model'
import { expect, it } from 'vitest'
import { namesOf, readFiles } from './files.ts'

const PNG = new Blob([new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 0])])
const WEBP = new Blob(['RIFF', new Uint8Array(4), 'WEBP'])
const asset = (id: string, kind: string, file = id) => ({ id, kind, file })
const doc = (...assets: object[]) => ({ assets }) as unknown as ProjectDoc
function source(files: Record<string, Blob>) {
  const asked: string[] = []
  return {
    asked,
    get: async (id: string) => {
      asked.push(id)
      const file = files[id]
      if (!file) throw new Error('gone')
      return file
    },
  }
}
it('takes PNG and WebP, and names what is missing or is something else', async () => {
  const from = source({
    png: PNG,
    webp: WEBP,
    gif: new Blob(['GIF89a']),
    empty: new Blob([]),
    font: new Blob(['x']),
  })
  const project = doc(
    ...['png', 'webp', 'gif', 'empty', 'gone'].map((id) => asset(id, 'image')),
    asset('font', 'font'),
    asset('song', 'sound'),
  )
  const { images, fonts, missing } = await readFiles(project, from, null)
  expect([[...images.keys()].sort(), [...fonts.keys()], missing.sort()]).toEqual([
    ['png', 'webp'],
    ['font'],
    ['empty', 'gif', 'gone'],
  ])
  expect(from.asked).not.toContain('song')
})
it('asks again only for files that are new or have changed', async () => {
  const from = source({ a: PNG, b: PNG, c: PNG })
  const first = doc(asset('a', 'image'), asset('b', 'image'))
  const files = await readFiles(first, from, null)
  from.asked.length = 0
  const next = doc(asset('a', 'image'), asset('b', 'image', 'other'), asset('c', 'image'))
  const have = { source: from, names: namesOf(first), files }
  await readFiles(next, from, have)
  expect(from.asked.sort()).toEqual(['b', 'c'])
  const other = source({ a: PNG, b: PNG })
  await readFiles(first, other, have)
  expect(other.asked.length).toBe(2)
})
