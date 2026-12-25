import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { measure } from './measure.ts'
import { READY_SOUNDS } from './ready-sounds.ts'
import { parseRecipe, type Recipe } from './recipe.ts'
import { render } from './render.ts'
import { encodeWav } from './wav.ts'

const read = (name: string) => JSON.parse(readFileSync(new URL(name, import.meta.url), 'utf8'))
const record = read('../ready/record.json') as {
  licence: string
  items: { id: string; sha256: string; bytes: number }[]
}
const approved = read('../game-sounds/recipes.json') as { id: string; take: number; recipe: Recipe }[]

test('each has a record, a name of its own and words to find it by', () => {
  expect(record.items.map(({ id }) => id)).toEqual(READY_SOUNDS.map(({ id }) => id))
  expect(record.licence).toBe('CC0-1.0')
  expect(new Set(READY_SOUNDS.map(({ name }) => name)).size).toBe(READY_SOUNDS.length)
  expect(READY_SOUNDS.every(({ about, words }) => about !== '' && words !== '')).toBe(true)
})
test.each(READY_SOUNDS)('$name is valid, and renders to exactly what is on record', ({ id, recipe }) => {
  expect(parseRecipe(recipe)).toEqual({ ok: true, recipe })
  const { samples, rate } = render(recipe)
  const wav = encodeWav(samples, rate)
  const item = record.items.find((each) => each.id === id)
  expect({ bytes: wav.length, sha256: createHash('sha256').update(wav).digest('hex') }).toEqual({
    bytes: item?.bytes,
    sha256: item?.sha256,
  })
})
test.each(READY_SOUNDS)(
  '$name is short, loud enough, does not clip, and has no click at its ends',
  ({ recipe }) => {
    const { seconds, peak, loudness, edge } = measure(render(recipe).samples)
    expect(seconds).toBeGreaterThan(0.03)
    expect(seconds).toBeLessThan(1)
    expect(peak).toBeLessThanOrEqual(-2.99)
    expect(loudness).toBeGreaterThan(-25)
    expect(loudness).toBeLessThan(-15.9)
    expect(edge).toBeLessThan(0.1)
  },
)
test('Door and Splash are the ones that the owner heard and approved', () => {
  for (const id of ['door', 'splash'])
    expect(READY_SOUNDS.find((each) => each.id === id)?.recipe).toEqual(
      approved.find((each) => each.id === id && each.take === 1)?.recipe,
    )
})
