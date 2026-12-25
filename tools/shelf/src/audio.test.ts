import type { SourceRecord } from '@knockabout/format'
import { describe, expect, test } from 'vitest'
import {
  loudestMoment,
  loudnessOf,
  meanPower,
  mp3Of,
  peakOf,
  RATE,
  readAudio,
  resampled,
  seamOf,
  shapeOf,
  trimmed,
  unlike,
  wavOf,
} from './audio.ts'
import { gate } from './gate.ts'
import { blended, NEAR } from './sounds.ts'

const tone = (hertz: number, seconds: number, level = 0.5, rate = RATE) =>
  Float32Array.from({ length: seconds * rate }, (_, i) => level * Math.sin((2 * Math.PI * hertz * i) / rate))

describe('sound', () => {
  test('a tone of 1 kHz at full scale is -3.01 LUFS, as BS.1770 says', () => {
    expect(loudnessOf([tone(997, 3, 1)])).toBeCloseTo(-3.01, 1)
    expect(loudestMoment(tone(997, 1, 1))).toBeCloseTo(-3.01, 1)
    // Two channels of the same are twice as strong.
    expect(loudnessOf([tone(997, 3, 0.1), tone(997, 3, 0.1)])).toBeCloseTo(-20, 1)
  })
  test('another rate keeps the tone, and leaves out what cannot be heard any more', () => {
    const same = resampled(tone(1000, 1, 0.5, 48_000), 48_000)
    expect(same.length).toBe(RATE)
    const wanted = tone(1000, 1)
    const off = same.slice(2000, 40_000).map((x, i) => x - (wanted[i + 2000] as number))
    expect(peakOf(off)).toBeLessThan(0.001)
    expect(
      Math.sqrt(meanPower(resampled(tone(30_000, 0.5, 0.5, 96_000), 96_000).slice(2000, 20_000))),
    ).toBeLessThan(0.001)
  })
  test('reads back the WAV that it writes, and a file of Sun’s kind that calls itself WAV', async () => {
    const { rate, channels } = await readAudio(wavOf(tone(440, 0.1)), 'a.wav')
    expect([rate, channels.length, channels[0]?.length]).toEqual([RATE, 1, 4410])
    const snd = new Uint8Array(24 + 4)
    const view = new DataView(snd.buffer)
    for (const [i, x] of [0x2e736e64, 24, 4, 1, 8000, 2].entries()) view.setUint32(i * 4, x)
    snd.set([0xff, 0x80, 0x00, 0xff], 24)
    const read = await readAudio(snd, 'b.wav')
    expect(read.rate).toBe(8000)
    expect(read.channels.map((each) => [...each])).toEqual([
      [0, -32_124 / 32_768],
      [32_124 / 32_768, 0],
    ])
    await expect(readAudio(new Uint8Array(100), 'c.wav')).rejects.toThrow('not a WAV')
  })
  test('silence at both ends goes', () => {
    const long = new Float32Array(RATE)
    long.set(tone(500, 0.2), 10_000)
    const { length } = trimmed(long)
    expect(length).toBeGreaterThan(0.2 * RATE - 10)
    expect(length).toBeLessThan(0.2 * RATE + 200)
  })
  test('a join: whole waves are smooth, a cut one jumps, silence at the end is a gap, a fade is a level', () => {
    expect(seamOf([tone(441, 2)]).jump).toBeLessThan(1.05)
    expect(seamOf([tone(441, 2.0005)]).jump).toBeGreaterThan(3)
    const quiet = tone(441, 3)
    quiet.fill(0, 2 * RATE)
    expect(seamOf([quiet]).gap).toBeCloseTo(1, 1)
    expect(seamOf([tone(441, 3).map((x, i) => x * (1 - i / (3 * RATE)))]).level).toBeGreaterThan(15)
  })
  test('blending makes a cut wave join itself', () => {
    const wind = Float32Array.from(
      { length: 4 * RATE },
      (_, i) => Math.sin(i ** 1.3 / 300) * (0.2 + i / RATE / 8),
    )
    const round = blended(wind)
    expect(round.length).toBe(3 * RATE)
    expect(Math.abs((round[0] as number) - (wind[3 * RATE] as number))).toBeLessThan(0.001)
    expect(seamOf([round]).jump).toBeLessThan(1.5)
  })
  test('near doubles are near, others are not', () => {
    const one = shapeOf(tone(440, 0.4))
    expect(unlike(one, shapeOf(tone(441, 0.4)))).toBeLessThan(NEAR)
    expect(unlike(one, shapeOf(tone(1800, 0.4)))).toBeGreaterThan(6)
  })
  test('a loop as MP3 says where it goes round, and is the same each time', async () => {
    const [a, b] = await Promise.all([mp3Of([tone(440, 1)], 96, true), mp3Of([tone(440, 1)], 96, true)])
    expect(a).toMatchObject({ loopStart: 0.25, loopEnd: 1.25 })
    expect(a.bytes).toEqual(b.bytes)
    expect((await mp3Of([tone(440, 1)], 96, false)).loopStart).toBeUndefined()
  })
})

describe('the licence gate', () => {
  const good: SourceRecord = {
    ...{ id: 'someone', title: 'Sounds', author: { name: 'Someone', url: '' }, licence: 'CC0-1.0' },
    sourceUrl: 'https://example.org/sounds',
    evidence: {
      ...{ quote: 'CC0', pageCapture: '', archiveLicence: 'LICENSE', archiveSha256: '' },
      ...{ checkedOn: '2026-12-24', checkedBy: 'an agent' },
    },
    ...{ authorship: 'original', ai: 'none-declared', status: 'active' },
  }
  test('lets a good record in', () => expect(gate('someone', good)).toEqual([]))
  test.each<[string, Partial<SourceRecord>]>([
    ['another licence', { licence: 'CC-BY-4.0' }],
    ['a font licence', { licence: 'OFL-1.1' }],
    ['no page', { sourceUrl: '' }],
    ['a script for a page', { sourceUrl: 'javascript:alert(1)' }],
    ['no evidence', { evidence: { ...good.evidence, quote: '' } }],
    ['no date', { evidence: { ...good.evidence, checkedOn: 'today' } }],
    ['an unclear maker', { authorship: 'unclear' }],
    ['unknown about AI', { ai: 'unknown' }],
    ['made with AI by others', { ai: 'disclosed' }],
    ['another id', { id: 'someone-else' }],
  ])('keeps out %s', (_, change) => expect(gate('someone', { ...good, ...change })).toHaveLength(1))
  test('our own must say that AI made them', () => {
    const ours = { ...good, id: 'knockabout-art', sourceUrl: '' }
    expect(gate('knockabout-art', { ...ours, ai: 'disclosed' })).toEqual([])
    expect(gate('knockabout-art', ours)).toHaveLength(1)
  })
})
