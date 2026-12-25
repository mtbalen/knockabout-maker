// The real script that goes into every game.
import { createHash } from 'node:crypto'
import { gzipSync } from 'node:zlib'
import { expect, test } from 'vitest'
import { gameParts, safeScript } from '../build/index.ts'

const parts = await gameParts()

test('it cannot end the element that it stands in', () => {
  const hostile = 'a="</script>";b="</SCRIPT x";c="<!--<script>"'
  expect(safeScript(hostile)).not.toMatch(/<\/script|<!--/i)
  expect(safeScript('$& </script>')).toBe('$& <\\/script>')
  expect(parts.script).not.toMatch(/<\/script|<!--/i)
  expect(parts.style).not.toContain('<')
})
test('its hashes are those of the very text', () => {
  const hash = (text: string) => `'sha256-${createHash('sha256').update(text).digest('base64')}'`
  expect(parts.scriptHash).toBe(hash(parts.script))
  expect(parts.styleHash).toBe(hash(parts.style))
})
test('it holds no other program: no sound encoder, no history, no editor', () => {
  expect(parts.script).not.toMatch(/LAME|libmp3|lame_|AGFzbQ/)
  expect(parts.script).not.toMatch(/WebAssembly\.(instantiate|compile)|react/i)
  const names = parts.programs.map(({ title }) => title)
  expect(names).toEqual([
    'Knockabout, which runs this game (MIT)',
    ...['colord (MIT)', 'earcut (ISC)', 'eventemitter3 (MIT)', 'ismobilejs (MIT)'],
    ...['pixi.js (MIT)', 'valibot (MIT)'],
  ])
  for (const { text } of parts.programs) expect(text).toMatch(/copyright/i)
})
test('it is small enough: spec 06', () => {
  expect(gzipSync(parts.script).length).toBeLessThan(260_000)
})
