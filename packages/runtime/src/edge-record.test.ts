import { createHash } from 'node:crypto'
import type { ProjectDoc } from '@knockabout/model'
import { expect, test } from 'vitest'
import type { EdgeRecord } from './api.ts'
import { recordEdges, recordedEdges } from './edge-record.ts'

const sumOf = (text: string) => createHash('sha256').update(text).digest('hex')
const file = new Blob(['a picture'])
const images = new Map([
  ['a_one', file],
  ['a_other', new Blob(['another'])],
])
const recordOf = (numbers: number[], of = 'a picture'): EdgeRecord => {
  const pictures = { [sumOf(of)]: numbers }
  return { sum: sumOf(JSON.stringify(pictures)), pictures }
}
const GOOD = [0, 0, 20, 30, 4, 5, 6, 7]

test('a record holds for the very bytes it was made from', async () => {
  const all = await recordedEdges(recordOf([...GOOD, 20, 0, 20, 30, 0, 0, 20, 30]), images)
  expect([...all.keys()]).toEqual([file])
  expect([...(all.get(file) ?? [])]).toEqual([
    ['a_one,0,0,20,30', { x: 4, y: 5, w: 6, h: 7 }],
    ['a_one,20,0,20,30', { x: 0, y: 0, w: 20, h: 30 }],
  ])
  expect((await recordedEdges(recordOf(GOOD, 'a picture that was changed'), images)).size).toBe(0)
})
test('a record that was changed, cut short or is no record says nothing', async () => {
  const good = recordOf(GOOD)
  const changed = { ...good, pictures: { [sumOf('a picture')]: [0, 0, 20, 30, 4, 5, 6, 6] } }
  for (const record of [undefined, null, 5, 'words', {}, { sum: good.sum }, { ...good, sum: '' }, changed])
    expect((await recordedEdges(record as never, images)).size).toBe(0)
})
test('a part that is not inside its frame is not taken', async () => {
  for (const part of [
    [-1, 5, 6, 7],
    [4, -1, 6, 7],
    [4, 5, 0, 7],
    [4, 5, 6, 0],
    [15, 5, 6, 7],
    [4, 24, 6, 7],
    [4, 5],
    [4, 5, null, 7],
  ]) {
    const all = await recordedEdges(recordOf([0, 0, 20, 30, ...part] as number[]), images)
    expect(all.get(file)?.size).toBe(0)
  }
})
test('where pictures cannot be read, as here, there is no record', async () => {
  const project = { picture: 'smooth', things: [] } as unknown as ProjectDoc
  expect(await recordEdges(project, { get: async () => file })).toBeNull()
})
