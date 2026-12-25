import { mp3, png, wav } from '../../src/testing.ts'
import { expect, run } from './vitest.ts'

import.meta.glob('../../src/*.test.ts', { eager: true })

/** The helpers must make files a browser can really use, or the tests prove little. */
async function decodes() {
  const picture = await createImageBitmap(new Blob([png(7, 3, 90)], { type: 'image/png' }))
  const sound = await new OfflineAudioContext(1, 1, 44_100).decodeAudioData(wav(4000).buffer)
  const tune = await new OfflineAudioContext(1, 1, 44_100).decodeAudioData(mp3(100).buffer)
  return { size: [picture.width, picture.height], seconds: sound.duration, tune: tune.duration }
}
/** One of each matcher that ought to fail. */
function catches(): number {
  const wrong = [
    () => expect(1).toBe(2),
    () => expect(0).toBe(-0),
    () => expect({ a: [1, new Map([[1, 2]])] }).toEqual({ a: [1, new Map([[1, 3]])] }),
    () => expect(Uint8Array.of(1, 2)).toEqual(Uint8Array.of(1, 3)),
    () => expect({ a: 1 }).toEqual({ a: 1, b: 2 }),
    () => expect('a').toMatch(/b/),
    () => expect(2).toBeLessThan(1),
    () => expect(1).not.toBe(1),
  ]
  return wrong.filter((work) => {
    try {
      work()
      return false
    } catch {
      return true
    }
  }).length
}
const tools = { run, decodes, catches }
declare global {
  interface Window {
    tools: typeof tools
  }
}
window.tools = tools
