import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { describe, expect, test } from 'vitest'
import { GAME_SOUNDS, TAKES } from './game-sounds.ts'
import { measure } from './measure.ts'
import { parseRecipe, type Recipe } from './recipe.ts'
import { render } from './render.ts'
import { encodeWav } from './wav.ts'

const folder = new URL('../game-sounds/', import.meta.url)
const read = (name: string) => readFileSync(new URL(name, folder))
const entries = JSON.parse(read('recipes.json').toString()) as { id: string; take: number; recipe: Recipe }[]
const record = JSON.parse(read('record.json').toString()) as {
  pack: { licence: string }
  items: { id: string; files: { from: string; sha256: string; bytes: number }[] }[]
}
const takes = (id: string) => entries.filter((e) => e.id === id).map((e) => measure(render(e.recipe).samples))

test('every listed sound has three takes, each with a file and a CC0 record', () => {
  expect(entries.map((e) => `${e.id}-${e.take}`)).toEqual(
    GAME_SOUNDS.flatMap((s) => Array.from({ length: TAKES }, (_, i) => `${s.id}-${i + 1}`)),
  )
  expect(record.items.map((i) => i.id)).toEqual(entries.map((e) => `${e.id}-${e.take}`))
  expect(record.pack.licence).toBe('CC0-1.0')
})

// This is also what keeps version 1 of the synthesiser still. If it fails after a change to the sound of the
// engine, saved recipes would change too: raise the recipe version instead.
test.each(entries)('$id $take is valid and still renders to exactly its file', ({ id, take, recipe }) => {
  expect(parseRecipe(recipe)).toEqual({ ok: true, recipe })
  const { samples, rate } = render(recipe)
  const wav = encodeWav(samples, rate)
  const hash = createHash('sha256').update(wav).digest('hex')
  const file = record.items.find((i) => i.id === `${id}-${take}`)?.files[0]
  expect(hash).toBe(file?.sha256)
  expect(
    createHash('sha256')
      .update(read(file?.from as string))
      .digest('hex'),
  ).toBe(hash)
})

test('takes differ from each other', () => {
  expect(new Set(record.items.map((i) => i.files[0]?.sha256)).size).toBe(entries.length)
})

describe('measured, because nobody has listened', () => {
  const every = (id: string, is: (m: ReturnType<typeof measure>) => boolean) =>
    expect(
      takes(id).filter((m) => !is(m)),
      id,
    ).toEqual([])
  test('length', () => {
    for (const { id, loop } of GAME_SOUNDS)
      every(id, (m) => (loop ? m.seconds === loop : m.seconds > 0.08 && m.seconds < 2))
    every('whistle-short', (m) => m.seconds < 0.4)
    every('whistle-long', (m) => m.seconds > 0.8)
  })
  test('pitch and colour', () => {
    every('hiss', (m) => m.centre > 4000)
    every('groan', (m) => m.centre > 250 && m.centre < 700 && m.centreEnd < m.centreStart)
    every('charge', (m) => m.centreEnd > m.centreStart * 2)
    every('clunk', (m) => m.centre < 900)
    every('door', (m) => m.centreEnd < m.centreStart)
    every('gate-grind', (m) => m.centre < 900)
    every('whistle-long', (m) => m.centre > 2200 && m.centre < 3300)
    every('rain', (m) => Math.abs(m.centreStart / m.centreEnd - 1) < 0.1 && m.loudness < -27.5)
    every('moth-munch', (m) => m.centre > 1500)
  })
})
