import * as fc from 'fast-check'
import { expect, it } from 'vitest'
import { choiceAt, layoutSpeech, type SpeechPlace } from './speech-layout.ts'

const VIEW = { width: 480, height: 270 }
const ROOM = { x0: 0, y0: 0, x1: 480, y1: 270 }
const PLAIN: SpeechPlace = { view: VIEW, room: ROOM, css: 4, touch: false }
const measure = (text: string, size: number) => text.length * size * 0.5
const FOUR = ['Yes', 'No', 'Perhaps', 'Never']
const say = (lines: number, choices: string[] = [], place = PLAIN) =>
  // 392 units of 6 hold 65 letters, or 56 of 7, so 55 fill a line.
  layoutSpeech({ speaker: 'Red', text: Array(lines).fill('x'.repeat(55)).join(' '), choices }, place, measure)
const tall = ({ box }: ReturnType<typeof say>) => box.y1 - box.y0

it('is 158 high for four choices and three lines, as the specification counts', () => {
  expect(tall(say(3, FOUR))).toBe(158 + 0)
  expect(say(3, FOUR).box).toMatchObject({ x0: 8, x1: 472, y1: 262 })
})
it('holds nine lines beside four choices at the usual size', () => {
  const nine = say(9, FOUR)
  expect([nine.size, nine.stopsAt, nine.lines.length]).toEqual([12, null, 9])
  expect(nine.box.y0).toBeGreaterThanOrEqual(8)
})
it('keeps text at 14 CSS pixels and rows at 24, or 44 after a touch', () => {
  const small = { ...PLAIN, css: 0.5 }
  expect(say(1, ['Yes'], small).size).toBe(28)
  const rows = (place: SpeechPlace) => {
    const [first] = say(1, ['Yes', 'No'], place).choices
    return ((first?.rect.y1 ?? 0) - (first?.rect.y0 ?? 0)) * place.css
  }
  expect(rows({ ...PLAIN, css: 1 })).toBe(24)
  expect(rows({ ...PLAIN, css: 1, touch: true })).toBe(44)
  expect(rows({ ...PLAIN, css: 4, touch: true })).toBe(80)
})
it('goes to two columns, then into the bars, then to smaller rows, and only then to smaller words', () => {
  const touch = { ...PLAIN, css: 1, touch: true }
  const two = say(4, FOUR, touch)
  expect(new Set(two.choices.map(({ rect }) => rect.x0)).size).toBe(2)
  const bars = { ...touch, room: { ...ROOM, y0: -60, y1: 330 } }
  // The bars are left alone while two columns fit in the view.
  expect(say(4, FOUR, bars)).toEqual(two)
  const out = say(9, FOUR, bars)
  expect(out.box.y1).toBe(322)
  expect(out.size).toBe(14)
  const rows = say(9, FOUR, touch).choices.map(({ rect }) => rect.y1 - rect.y0)
  expect(rows[0]).toBe(24)
  const long = say(40, FOUR, touch)
  expect(long.size).toBeLessThan(14)
  expect(long.stopsAt).toBeGreaterThan(0)
})
it('leaves out empty choices and keeps their numbers', () => {
  const { choices } = say(1, ['Yes', '', 'Perhaps', ''])
  expect(choices.map(({ number }) => number)).toEqual([1, 3])
  expect(choices[1]?.rect.y0).toBe(choices[0]?.rect.y1)
})
it('finds the choice under a point', () => {
  const layout = say(1, FOUR)
  for (const { number, rect } of layout.choices)
    expect(choiceAt(layout, { x: (rect.x0 + rect.x1) / 2, y: rect.y0 + 1 })).toBe(number)
  expect(choiceAt(layout, { x: 0, y: 0 })).toBeNull()
})
it('is never outside its room, and nothing in it is outside the box', async () => {
  const words = fc.string({ maxLength: 600 })
  await fc.assert(
    fc.property(
      words,
      fc.array(fc.string({ maxLength: 80 }), { maxLength: 4 }),
      fc.double({ min: 0.3, max: 8, noNaN: true }),
      fc.boolean(),
      fc.integer({ min: 0, max: 200 }),
      (text, choices, css, touch, bar) => {
        const room = { x0: 0, y0: -bar, x1: 480, y1: 270 + bar }
        const layout = layoutSpeech(
          { speaker: 'Red', text, choices },
          { view: VIEW, room, css, touch },
          measure,
        )
        const { box, lines, line, choices: rows } = layout
        expect(box.y0).toBeGreaterThanOrEqual(room.y0)
        expect(box.y1).toBeLessThanOrEqual(room.y1)
        for (const { y } of lines) expect(y + line).toBeLessThanOrEqual(box.y1 + 1e-6)
        for (const { rect, text: words, size } of rows) {
          expect(rect.y1).toBeLessThanOrEqual(box.y1 + 1e-6)
          expect(measure(words, size)).toBeLessThanOrEqual(rect.x1 - rect.x0 + 1e-6)
        }
      },
    ),
  )
})

// A phone of 844 x 390 with a view of 640 x 360: a stick low on the left, two buttons low on the right.
const PHONE: SpeechPlace = {
  view: { width: 640, height: 360 },
  room: { x0: -69.5, y0: 0, x1: 709.5, y1: 360 },
  css: 390 / 360,
  touch: true,
}
const onPhone = (...rects: [number, number, number, number][]) =>
  rects.map(([x0, y0, x1, y1]) => {
    const [x, y] = [(n: number) => (n - 422) / PHONE.css + 320, (n: number) => (n - 195) / PHONE.css + 180]
    return { x0: x(x0), y0: y(y0), x1: x(x1), y1: y(y1) }
  })
const STICK: [number, number, number, number] = [16, 262, 128, 374]
const ONE: [number, number, number, number] = [760, 306, 828, 374]
const TWO: [number, number, number, number] = [678, 306, 746, 374]
const clear = (layout: ReturnType<typeof say>, taken: readonly SpeechPlace['room'][]) =>
  taken.every(
    ({ x0, y0, x1, y1 }) =>
      x1 <= layout.box.x0 || x0 >= layout.box.x1 || y1 <= layout.box.y0 || y0 >= layout.box.y1,
  )
it('lies between a stick and buttons, and its words with it', () => {
  const taken = onPhone(STICK, ONE, TWO)
  const plain = say(2, [], PHONE)
  expect(clear(plain, taken)).toBe(false)
  const layout = say(2, [], { ...PHONE, taken })
  expect(clear(layout, taken)).toBe(true)
  expect(layout.box.y1).toBe(plain.box.y1)
  expect(layout.size).toBe(plain.size)
  expect(layout.lines.length).toBeGreaterThan(plain.lines.length)
  expect(layout.portrait.x0).toBeGreaterThan(layout.box.x0)
  for (const { text, x } of layout.lines)
    expect(x + measure(text, layout.size)).toBeLessThanOrEqual(layout.box.x1)
})
it('gives way to Action 1 alone by as little as it must', () => {
  const taken = onPhone(ONE)
  const layout = say(2, FOUR, { ...PHONE, taken })
  expect(clear(layout, taken)).toBe(true)
  expect(layout.box.x0).toBe(say(2, FOUR, PHONE).box.x0)
  expect(layout.box.x1).toBeLessThan((taken[0] as { x0: number }).x0)
  expect(layout.box.x1).toBeGreaterThan((taken[0] as { x0: number }).x0 - 8)
})
it('goes above controls that leave too little between them', () => {
  const taken = onPhone([16, 262, 300, 374], [500, 306, 828, 374])
  const layout = say(1, [], { ...PHONE, taken })
  expect(clear(layout, taken)).toBe(true)
  expect(layout.box.x1 - layout.box.x0).toBeGreaterThan(600)
  // With no room there either, it is as if they were not there.
  expect(say(20, FOUR, { ...PHONE, taken })).toEqual(say(20, FOUR, PHONE))
})
it('leaves controls alone that are nowhere near it, and never goes down among those below the view', () => {
  const far = [{ x0: 0, y0: 0, x1: 60, y1: 60 }]
  expect(say(2, [], { ...PHONE, taken: far })).toEqual(say(2, [], PHONE))
  // Held upright: the view is in the middle, with a high bar under it.
  const upright = { ...PHONE, css: 390 / 640, room: { x0: 0, y0: -512, x1: 640, y1: 872 } }
  const under = [{ x0: 60, y0: 560, x1: 240, y1: 740 }]
  expect(say(1, [], { ...upright, taken: under })).toEqual(say(1, [], upright))
  const long = say(24, FOUR, { ...upright, taken: under })
  expect(say(24, FOUR, upright).box.y1).toBeGreaterThan(560)
  expect(long.box.y1).toBeLessThan(560)
})
it('covers no control for any words and any two places low at the sides', async () => {
  await fc.assert(
    fc.property(
      fc.integer({ min: 1, max: 6 }),
      fc.integer({ min: 0, max: 4 }),
      fc.integer({ min: 0, max: 150 }),
      fc.integer({ min: 480, max: 640 }),
      fc.integer({ min: 200, max: 350 }),
      (lines, choices, left, right, top) => {
        const taken = [
          { x0: -60, y0: top, x1: left, y1: 350 },
          { x0: right, y0: top, x1: 700, y1: 350 },
        ]
        const place = { ...PHONE, taken }
        const layout = say(lines, FOUR.slice(0, choices), place)
        const plain = say(lines, FOUR.slice(0, choices), PHONE)
        // Unless there is no room at all, when nothing changes.
        expect(clear(layout, taken) || layout.box.x0 === plain.box.x0).toBe(true)
        if (right - left > 330 && lines < 4 && choices < 2) expect(clear(layout, taken)).toBe(true)
      },
    ),
  )
})
