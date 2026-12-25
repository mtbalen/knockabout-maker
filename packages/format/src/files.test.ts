import { describe, expect, test } from 'vitest'
import { agrees, checkFile, PixelBudget } from './files.ts'
import { LIMITS } from './limits.ts'
import { sha256 } from './platform.ts'
import { png } from './testing.ts'
import { Refusal } from './words.ts'

describe('checkFile', () => {
  test('gives the media for a file named after its hash', async () => {
    const bytes = png(1, 1)
    expect(await checkFile(`assets/${await sha256(bytes)}.png`, bytes)).toEqual({
      ok: true,
      media: { type: 'image', width: 1, height: 1 },
    })
  })
  test('refuses a name that is not a hash and a known extension', async () => {
    const bytes = png(1, 1)
    expect(await checkFile('crab.png', bytes)).toEqual({ ok: false, problem: 'not-allowed' })
    expect(await checkFile(`assets/${'0'.repeat(64)}.svg`, bytes)).toEqual({
      ok: false,
      problem: 'not-allowed',
    })
    expect(await checkFile(`assets/${'A'.repeat(64)}.png`, bytes)).toEqual({
      ok: false,
      problem: 'not-allowed',
    })
  })
  test('a file of exactly the limit is not too-big', async () => {
    const name = `assets/${'0'.repeat(64)}.png`
    expect(await checkFile(name, new Uint8Array(LIMITS.fileBytes))).toEqual({
      ok: false,
      problem: 'damaged',
    })
    expect(await checkFile(name, new Uint8Array(LIMITS.fileBytes + 1))).toEqual({
      ok: false,
      problem: 'too-big',
    })
  })
})

test('sounds and fonts cost no pixels, and do not upset the count of those of pictures', () => {
  const budget = new PixelBudget()
  const big = { type: 'image', width: 4096, height: 4096 } as const
  let pictures = 0
  budget.add({ type: 'audio', seconds: 600 })
  budget.add({ type: 'font' })
  let refused = false
  try {
    for (; pictures < 100; pictures++) budget.add(big)
  } catch (error) {
    refused = error instanceof Refusal
  }
  expect([pictures, refused]).toEqual([LIMITS.pixels / 4096 ** 2, true])
})

test('a sound may be a quarter of a second longer or shorter than its record says', () => {
  const bytes = new Uint8Array(10)
  expect(agrees({ kind: 'sound', bytes: 10, seconds: 0.75 }, bytes, { type: 'audio', seconds: 0.5 })).toBe(
    true,
  )
  expect(agrees({ kind: 'sound', bytes: 10, seconds: 0.76 }, bytes, { type: 'audio', seconds: 0.5 })).toBe(
    false,
  )
})
