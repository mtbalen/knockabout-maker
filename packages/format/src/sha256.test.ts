import * as fc from 'fast-check'
import { expect, test } from 'vitest'
import { sha256 } from './platform.ts'
import { sha256Now } from './sha256.ts'

/** What the platform itself says. These tests also run inside browsers, where node:crypto does not exist. */
const right = async (bytes: Uint8Array) =>
  [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes.slice()))]
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('')

test('every length around the ends of blocks', async () => {
  for (let length = 0; length < 260; length++) {
    const bytes = Uint8Array.from({ length }, (_, i) => (i * 151 + length) & 255)
    expect(sha256Now(bytes), `${length} bytes`).toBe(await right(bytes))
  }
})
test('a part of something larger', async () => {
  const all = Uint8Array.from({ length: 400 }, (_, i) => (i * 37) & 255)
  for (const from of [1, 4, 63, 64, 100]) {
    const part = all.subarray(from, from + 200)
    expect(sha256Now(part), `from ${from}`).toBe(await right(part))
  }
})
test('any bytes, the same as the browser gives', async () => {
  await fc.assert(
    fc.asyncProperty(fc.uint8Array({ maxLength: 5000, size: 'max' }), async (bytes) => {
      expect(sha256Now(bytes)).toBe(await right(bytes))
      expect(sha256Now(bytes)).toBe(await sha256(bytes))
    }),
  )
})
test('a long sound', async () => {
  const bytes = new Uint8Array(3_000_001).fill(0xff)
  expect(sha256Now(bytes)).toBe(await right(bytes))
})
