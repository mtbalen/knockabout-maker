import { inflateSync } from 'node:zlib'
import { checkMedia } from '@knockabout/format'
import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { onPaper, roomFor } from './paper.ts'
import { pngOf } from './png.ts'
import {
  acrossMiddle,
  blank,
  colourAt,
  coloursOf,
  cut,
  fill,
  flatBackground,
  flipped,
  type Ink,
  inkOf,
  isClear,
  laid,
  lineShare,
  type Point,
  type Raster,
  Stroke,
  scaled,
  seeThrough,
  without,
} from './raster.ts'
import { steady } from './steady.ts'
import { stepOf } from './walk.ts'

const DARK: Ink = [28, 22, 38]
const GOLD: Ink = [249, 203, 75]
const at = ({ width, data }: Raster, x: number, y: number) => [
  ...data.subarray((y * width + x) * 4, (y * width + x) * 4 + 4),
]
const full = (w: number, h: number, [r, g, b]: Ink) => {
  const out = blank(w, h)
  for (let i = 0; i < w * h; i++) out.data.set([r, g, b, 255], i * 4)
  return out
}
/** What is seen when it lies on a colour. */
const over = (picture: Raster, ground: Ink) =>
  laid(full(picture.width, picture.height, ground), picture, { x: 0, y: 0 })
const ring = (size: number, thick = 10, ink = DARK) => {
  const stroke = new Stroke(blank(size, size), ink, false)
  stroke.oval({ x: size * 0.15, y: size * 0.15 }, { x: size * 0.85, y: size * 0.85 }, thick, false)
  return stroke.result
}

describe('strokes', () => {
  it('draws a smooth line of the thickness asked for', () => {
    const stroke = new Stroke(blank(100, 60), DARK, false)
    stroke.line({ x: 10, y: 30 }, { x: 90, y: 30 }, 10)
    let cover = 0
    for (let y = 0; y < 60; y++) cover += (at(stroke.result, 50, y)[3] as number) / 255
    expect(cover).toBeCloseTo(10, 1)
    expect(at(stroke.result, 50, 30)).toEqual([...DARK, 255])
    // Round ends: the corner is empty, and the tip is not.
    expect(at(stroke.result, 5, 25)[3]).toBe(0)
    expect(at(stroke.result, 6, 30)[3]).toBe(255)
  })
  it('has soft edges on a slope, and every edge pixel has the colour of the line', () => {
    const stroke = new Stroke(blank(80, 80), DARK, false)
    stroke.line({ x: 10, y: 12 }, { x: 70, y: 55 }, 8)
    let soft = 0
    for (let i = 0; i < 6400; i++) {
      const [r, g, b, a] = stroke.result.data.subarray(i * 4, i * 4 + 4) as unknown as number[]
      if (a === 0) continue
      expect([r, g, b]).toEqual(DARK)
      if (a !== 255) soft++
    }
    expect(soft).toBeGreaterThan(100)
  })
  it('covers once, however often it goes over the same place', () => {
    const once = new Stroke(blank(60, 60), DARK, false)
    const often = new Stroke(blank(60, 60), DARK, false)
    once.line({ x: 10, y: 10 }, { x: 50, y: 40 }, 6)
    for (let i = 0; i < 9; i++) often.line({ x: 10, y: 10 }, { x: 50, y: 40 }, 6)
    expect(often.result.data).toEqual(once.result.data)
  })
  it('rubs out, softly, and leaves no colour in what is clear', () => {
    const stroke = new Stroke(full(40, 40, GOLD), null, false)
    stroke.line({ x: 20, y: 0 }, { x: 20, y: 40 }, 10)
    expect(at(stroke.result, 20, 20)).toEqual([0, 0, 0, 0])
    expect(at(stroke.result, 5, 20)).toEqual([...GOLD, 255])
  })
  it('leaves the picture it began with alone, and can start again', () => {
    const base = full(40, 40, GOLD)
    const stroke = new Stroke(base, DARK, false)
    stroke.box({ x: 5, y: 5 }, { x: 35, y: 30 }, 4, true)
    expect(base.data).toEqual(full(40, 40, GOLD).data)
    stroke.reset()
    expect(stroke.result.data).toEqual(base.data)
    expect(stroke.touched).toBeNull()
    stroke.line({ x: 5, y: 5 }, { x: 9, y: 9 }, 4)
    expect(at(stroke.result, 7, 7)).toEqual([...DARK, 255])
  })
  it('draws whole pixels without gaps in pixel pictures', async () => {
    await fc.assert(
      fc.property(fc.tuple(fc.nat(31), fc.nat(31), fc.nat(31), fc.nat(31)), ([ax, ay, bx, by]) => {
        const stroke = new Stroke(blank(32, 32), GOLD, true)
        stroke.line({ x: ax + 0.4, y: ay + 0.7 }, { x: bx + 0.1, y: by + 0.9 }, 1)
        let n = 0
        for (let i = 3; i < stroke.result.data.length; i += 4) {
          expect([0, 255]).toContain(stroke.result.data[i])
          if (stroke.result.data[i]) n++
        }
        expect(n).toBe(Math.max(Math.abs(ax - bx), Math.abs(ay - by)) + 1)
        expect(at(stroke.result, ax, ay)[3]).toBe(255)
        expect(at(stroke.result, bx, by)[3]).toBe(255)
      }),
    )
  })
  it('fills a box and an oval up to their lines', () => {
    for (const shape of ['box', 'oval'] as const) {
      const stroke = new Stroke(blank(100, 80), DARK, false)
      stroke[shape]({ x: 90, y: 70 }, { x: 10, y: 10 }, 6, true)
      for (let x = 12; x < 88; x++) expect(at(stroke.result, x, 40)).toEqual([...DARK, 255])
      expect(at(stroke.result, 50, 3)[3]).toBe(0)
      const open = new Stroke(blank(100, 80), DARK, false)
      open[shape]({ x: 90, y: 70 }, { x: 10, y: 10 }, 6, false)
      expect(at(open.result, 50, 40)[3]).toBe(0)
      expect(at(open.result, 10, 40)[3]).toBe(255)
    }
  })
  it('may run outside the picture', () => {
    const stroke = new Stroke(blank(20, 20), DARK, false)
    stroke.line({ x: -50, y: -50 }, { x: -30, y: -40 }, 8)
    expect(stroke.touched).toBeNull()
    stroke.line({ x: -10, y: 10 }, { x: 60, y: 10 }, 8)
    expect(at(stroke.result, 0, 10)[3]).toBe(255)
  })
})

describe('as in our own pictures', () => {
  it('puts a dark line round a full shape, and no other colour between them', () => {
    for (const shape of ['box', 'oval'] as const)
      for (const hard of [false, true]) {
        const stroke = new Stroke(blank(100, 80), GOLD, hard, false, { outline: DARK })
        stroke[shape]({ x: 10, y: 10 }, { x: 90, y: 70 }, 8, true)
        expect(at(stroke.result, 50, 40)).toEqual([...GOLD, 255])
        expect(at(stroke.result, 10, 40)).toEqual([...DARK, 255])
        for (let x = 11; x < 50; x++) {
          const [r, g, b, a] = at(stroke.result, x, 40) as [number, number, number, number]
          expect(a).toBe(255)
          // On the way from the one colour to the other, and nowhere else.
          const share = (r - DARK[0]) / (GOLD[0] - DARK[0])
          expect(Math.abs(g - DARK[1] - share * (GOLD[1] - DARK[1]))).toBeLessThan(2)
          expect(Math.abs(b - DARK[2] - share * (GOLD[2] - DARK[2]))).toBeLessThan(2)
        }
        const first = stroke.result.data.slice()
        stroke.reset()
        expect(isClear(stroke.result)).toBe(true)
        stroke[shape]({ x: 10, y: 10 }, { x: 90, y: 70 }, 8, true)
        expect(stroke.result.data).toEqual(first)
      }
  })
  it('leaves a dark line on top when a colour goes over it, soft edges too', () => {
    const base = blank(100, 60)
    const line = new Stroke(base, DARK, false)
    line.line({ x: 10, y: 28 }, { x: 90, y: 33 }, 8)
    const red: Ink = [212, 96, 70]
    const colour = new Stroke(line.result, red, false, false, { under: DARK })
    colour.line({ x: 50, y: 5 }, { x: 50, y: 55 }, 30)
    // The other order: the colour first, and the line over it. That is what it should look like.
    const other = new Stroke(base, red, false)
    other.line({ x: 50, y: 5 }, { x: 50, y: 55 }, 30)
    const over = new Stroke(other.result, DARK, false)
    over.line({ x: 10, y: 28 }, { x: 90, y: 33 }, 8)
    let most = 0
    for (let i = 0; i < over.result.data.length; i++)
      if (i % 4 === 3 || (over.result.data[i | 3] as number) > 250)
        most = Math.max(most, Math.abs((over.result.data[i] as number) - (colour.result.data[i] as number)))
    expect(most).toBeLessThan(26)
    expect(at(colour.result, 50, 30)).toEqual([...DARK, 255])
    expect(at(new Stroke(line.result, red, false).result, 50, 30)).toEqual([...DARK, 255])
    expect(lineShare(line.result, 30 * 100 + 50, DARK)).toBe(1)
    expect(lineShare(line.result, 5 * 100 + 50, DARK)).toBe(0)
  })
  it('sees no dark line where there is none: the edge of another colour is painted over like the rest', () => {
    const blue: Ink = [70, 89, 140]
    const disc = new Stroke(blank(60, 60), blue, false)
    disc.line({ x: 30, y: 30 }, { x: 30, y: 30 }, 40)
    const over = (under: Ink | null) => {
      const stroke = new Stroke(disc.result, GOLD, false, false, { under })
      stroke.line({ x: 30, y: 10 }, { x: 30, y: 50 }, 14)
      return stroke.result.data
    }
    expect(over(DARK)).toEqual(over(null))
  })
  it('makes one head of a shape over the middle, as far on both sides', () => {
    expect(acrossMiddle({ x: 60, y: 5 }, { x: 20, y: 50 }, 50)).toEqual([
      { x: 20, y: 5 },
      { x: 80, y: 50 },
    ])
    expect(acrossMiddle({ x: 45, y: 5 }, { x: 95, y: 50 }, 50)[0]).toEqual({ x: 5, y: 5 })
    for (const [a, b] of [
      [10, 40],
      [60, 90],
      [50, 70],
    ] as const)
      expect(acrossMiddle({ x: a, y: 1 }, { x: b, y: 2 }, 50)).toEqual([
        { x: a, y: 1 },
        { x: b, y: 2 },
      ])
  })
})

describe('over the edge of the paper', () => {
  it('knows how far a stroke would go, on both sides too', () => {
    const stroke = new Stroke(blank(100, 100), DARK, false)
    stroke.line({ x: 50, y: 50 }, { x: 120, y: 104 }, 10)
    expect(stroke.reach).toEqual({ x: 45, y: 45, w: 80, h: 64 })
    stroke.reset()
    expect(stroke.reach).toBeNull()
    const both = new Stroke(blank(100, 100), DARK, false, true)
    both.line({ x: 50, y: 50 }, { x: 120, y: 50 }, 10)
    expect(both.reach).toEqual({ x: -25, y: 45, w: 150, h: 10 })
    const hard = new Stroke(blank(32, 32), DARK, true)
    hard.line({ x: 30, y: 5 }, { x: 35, y: 5 }, 1)
    expect(hard.reach).toEqual({ x: 30, y: 5, w: 6, h: 1 })
  })
  it('finds paper with room for it, larger on both sides alike', async () => {
    const paper = { width: 256, height: 256 }
    expect(roomFor(paper, { x: 0, y: 0, w: 256, h: 256 }, 4)).toBeNull()
    expect(roomFor(paper, { x: -3, y: 5, w: 20, h: 254 }, 4)).toBeNull()
    await fc.assert(
      fc.property(fc.integer({ min: 4, max: 120 }), fc.boolean(), (over, below) => {
        const next = roomFor(paper, { x: 20, y: below ? 100 : -over, w: 30, h: below ? 156 + over : 200 }, 4)
        expect(next?.width).toBe(256)
        const more = ((next?.height ?? 0) - 256) / 2
        expect(more).toBeGreaterThanOrEqual(over)
        expect(more % 32).toBe(0)
      }),
    )
    // A hand that slips far away, and paper that cannot grow further.
    expect(roomFor(paper, { x: 0, y: 0, w: 9000, h: 10 }, 4)).toEqual({ width: 512, height: 256 })
    expect(roomFor({ width: 2000, height: 100 }, { x: 0, y: 0, w: 2100, h: 10 }, 4)).toEqual({
      width: 2048,
      height: 100,
    })
    expect(roomFor({ width: 2048, height: 2048 }, { x: -50, y: 0, w: 100, h: 10 }, 4)).toBeNull()
  })
})

describe('both sides', () => {
  const isEven = (picture: Raster) => expect(flipped(picture, 'across').data).toEqual(picture.data)
  it('does everything on the other side of the middle too, smooth and in pixels', () => {
    for (const hard of [false, true]) {
      for (const width of [60, 61]) {
        const stroke = new Stroke(blank(width, 40), DARK, hard, true)
        stroke.line({ x: 8.3, y: 5.1 }, { x: 24.9, y: 30.4 }, hard ? 2 : 5)
        isEven(stroke.result)
        expect(at(stroke.result, width - 1 - 16, 18)[3]).toBe(255)
        const box = stroke.touched
        expect(box?.x).toBeLessThan(9)
        expect((box?.x ?? 0) + (box?.w ?? 0)).toBeGreaterThan(width - 10)
        stroke.reset()
        expect(isClear(stroke.result)).toBe(true)
        stroke.oval({ x: 5, y: 5 }, { x: 25, y: 30 }, 4, true)
        isEven(stroke.result)
      }
    }
  })
})

describe('fill', () => {
  /** Along a line from the middle outwards: never paler than the paler, nor darker than the darker, of its colours. */
  const noRim = (picture: Raster, ground: Ink, colours: readonly Ink[]) => {
    const seen = over(picture, ground)
    const { width } = seen
    for (let turn = 0; turn < 64; turn++) {
      const [dx, dy] = [Math.cos((turn / 32) * Math.PI), Math.sin((turn / 32) * Math.PI)]
      for (let far = 0; far < width * 0.35; far++) {
        const colour = at(seen, Math.floor(width / 2 + dx * far), Math.floor(width / 2 + dy * far))
        for (let k = 0; k < 3; k++) {
          expect(colour[k]).toBeGreaterThanOrEqual(Math.min(...colours.map((each) => each[k] as number)) - 3)
          expect(colour[k]).toBeLessThanOrEqual(Math.max(...colours.map((each) => each[k] as number)) + 3)
        }
      }
    }
  }
  const middle = (size: number): Point => ({ x: size / 2, y: size / 2 })

  it('reaches the line without a pale or dark rim, on any background', () => {
    for (const thick of [3, 5, 10]) {
      const { picture, ranOut } = fill(ring(120, thick), middle(120), GOLD, false)
      expect(ranOut).toBe(false)
      for (const ground of [
        [255, 0, 255],
        [255, 255, 255],
        [0, 255, 0],
      ] as Ink[])
        noRim(picture, ground, [DARK, GOLD])
      // Inside the line nothing is see-through any more.
      for (let x = 60; x < 102; x++) expect(at(picture, x, 60)[3], `${thick} ${x}`).toBe(255)
      expect(at(picture, 2, 2)[3]).toBe(0)
    }
  })
  it('mixes the edge as if the colour had been there before the line', () => {
    const { picture } = fill(ring(120), middle(120), GOLD, false)
    const under = new Stroke(blank(120, 120), GOLD, false)
    under.oval({ x: 18, y: 18 }, { x: 102, y: 102 }, 2, true)
    const right = laid(under.result, ring(120), { x: 0, y: 0 })
    for (let y = 0; y < 120; y++) {
      for (let x = 0; x < 120; x++) {
        if (Math.hypot(x + 0.5 - 60, y + 0.5 - 60) > 41) continue
        for (let k = 0; k < 4; k++)
          expect(
            Math.abs((at(picture, x, y)[k] as number) - (at(right, x, y)[k] as number)),
            `${x} ${y}`,
          ).toBeLessThan(6)
      }
    }
  })
  it('can change a colour again and again, also beside another colour', () => {
    let picture = ring(120)
    for (const ink of [GOLD, [40, 90, 200], [255, 255, 255], [200, 60, 50]] as Ink[])
      picture = fill(picture, middle(120), ink, false).picture
    noRim(picture, [0, 255, 0], [DARK, [200, 60, 50]])
    const outside = fill(
      fill(ring(120, 4), middle(120), GOLD, false).picture,
      { x: 2, y: 2 },
      [70, 160, 70],
      false,
    )
    noRim(outside.picture, [255, 0, 255], [DARK, GOLD, [70, 160, 70]])
  })
  it('finds the line, though something brighter lies behind it', () => {
    const outside = fill(ring(120, 3), { x: 2, y: 2 }, [255, 255, 255], false).picture
    const { picture } = fill(outside, middle(120), GOLD, false)
    for (let x = 61; x < 101; x++) {
      const colour = at(picture, x, 60)
      // Between gold and the dark line there is no white, and nothing see-through.
      expect(colour[2], String(x)).toBeLessThanOrEqual(GOLD[2] + 3)
      expect(colour[3]).toBe(255)
    }
  })
  it('stays on its side of a thin line, also with the same colour behind it', () => {
    const size = 60
    const half = (ink: Ink) => ink.map((part, k) => (part + (DARK[k] as number)) >> 1)
    for (const behind of [[40, 90, 200], GOLD] as Ink[]) {
      const base = full(size, size, GOLD)
      for (let y = 0; y < size; y++) {
        for (let x = 30; x < size; x++) base.data.set([...behind, 255], (y * size + x) * 4)
        // One soft pixel on either side of a line that is one pixel wide.
        base.data.set([...half(GOLD), 255], (y * size + 29) * 4)
        base.data.set([...DARK, 255], (y * size + 30) * 4)
        base.data.set([...half(behind), 255], (y * size + 31) * 4)
      }
      const { picture } = fill(base, { x: 5, y: 30 }, [255, 255, 255], false)
      expect(at(picture, 28, 30)).toEqual([255, 255, 255, 255])
      for (const x of [30, 31, 32, 40]) expect(at(picture, x, 30), String(x)).toEqual(at(base, x, 30))
    }
  })
  it('changes the colour of a line, and its outer edge stays soft', () => {
    const { picture } = fill(ring(120), { x: 18, y: 60 }, GOLD, false)
    for (let i = 0; i < 14400; i++) {
      const [r, g, b, a] = picture.data.subarray(i * 4, i * 4 + 4) as unknown as [
        number,
        number,
        number,
        number,
      ]
      if (a < 40) continue
      expect(Math.abs(r - GOLD[0]) + Math.abs(g - GOLD[1]) + Math.abs(b - GOLD[2]), String(i)).toBeLessThan(
        30,
      )
    }
  })
  it('does not run out through a small gap, and says so when it runs out through a large one', () => {
    const gap = (size: number) => {
      const stroke = new Stroke(ring(160), null, true)
      stroke.block({ x: 125, y: 80 - size / 2, w: 25, h: size })
      return stroke.result
    }
    const small = fill(gap(6), middle(160), GOLD, false)
    expect(small.ranOut).toBe(false)
    expect(at(small.picture, 80, 80)).toEqual([...GOLD, 255])
    expect(at(small.picture, 40, 80)).toEqual([...GOLD, 255])
    expect(at(small.picture, 158, 80)[3]).toBe(0)
    const large = fill(gap(40), middle(160), GOLD, false)
    expect(large.ranOut).toBe(true)
    expect(at(large.picture, 158, 80)[3]).toBe(255)
  })
  it('fills only equal pixels in pixel pictures', async () => {
    const stroke = new Stroke(blank(16, 16), DARK, true)
    stroke.box({ x: 2, y: 2 }, { x: 12, y: 12 }, 1, false)
    const { picture } = fill(stroke.result, { x: 6, y: 6 }, GOLD, true)
    const colours = new Set(Array.from({ length: 256 }, (_, i) => at(picture, i % 16, i >> 4).join()))
    expect(colours).toEqual(new Set(['0,0,0,0', [...DARK, 255].join(), [...GOLD, 255].join()]))
    expect(at(picture, 3, 3)).toEqual([...GOLD, 255])
    expect(at(picture, 1, 1)[3]).toBe(0)
    // A shade drawn on purpose between two colours is not a soft edge.
    const shades = full(9, 9, [200, 200, 200])
    for (let y = 0; y < 9; y++) {
      shades.data.set([100, 100, 100, 255], (y * 9 + 5) * 4)
      for (let x = 6; x < 9; x++) shades.data.set([0, 0, 0, 255], (y * 9 + x) * 4)
    }
    expect(at(fill(shades, { x: 1, y: 1 }, GOLD, true).picture, 5, 4)).toEqual([100, 100, 100, 255])
  })
})

describe('parts and colours', () => {
  it('cuts, clears, moves and flips', () => {
    const base = blank(20, 20)
    base.data.set([1, 2, 3, 255], (4 * 20 + 3) * 4)
    const part = cut(base, { x: 2, y: 2, w: 6, h: 5 })
    expect(at(part, 1, 2)).toEqual([1, 2, 3, 255])
    const under = without(base, { x: 2, y: 2, w: 6, h: 5 })
    expect(isClear(under)).toBe(true)
    expect(at(laid(under, part, { x: 10, y: 10 }), 11, 12)).toEqual([1, 2, 3, 255])
    expect(at(flipped(base, 'across'), 16, 4)).toEqual([1, 2, 3, 255])
    expect(at(flipped(base, 'down'), 3, 15)).toEqual([1, 2, 3, 255])
    expect(isClear(laid(under, part, { x: -40, y: 0 }))).toBe(true)
  })
  it('keeps the drawing in the middle of larger paper', () => {
    expect(at(onPaper(full(4, 4, GOLD), 10, 8), 3, 2)).toEqual([...GOLD, 255])
    expect(at(onPaper(full(4, 4, GOLD), 10, 8), 2, 2)[3]).toBe(0)
    expect(isClear(onPaper(full(8, 8, GOLD), 4, 4))).toBe(false)
  })
  it('names the colours in use, the largest first, without the shades of soft edges', () => {
    const { picture } = fill(ring(120), { x: 60, y: 60 }, GOLD, false)
    expect(coloursOf(picture).slice(0, 2)).toEqual(['#f9cb4b', '#1c1626'])
    expect(coloursOf(picture).length).toBeLessThan(5)
    expect(colourAt(picture, { x: 60, y: 60 })).toBe('#f9cb4b')
    expect(colourAt(picture, { x: 1, y: 1 })).toBeNull()
    expect(colourAt(picture, { x: -1, y: 1 })).toBeNull()
    expect(inkOf('#f9cb4b')).toEqual(GOLD)
  })
})

describe('pictures from elsewhere', () => {
  const WHITE: Ink = [255, 255, 255]
  const scan = () => over(fill(ring(120), { x: 60, y: 60 }, WHITE, false).picture, WHITE)
  it('makes a flat background see-through, without a rim, and leaves the inside', () => {
    const picture = scan()
    const clear = seeThrough(picture, false) as Raster
    expect(at(clear, 2, 2)[3]).toBe(0)
    expect(at(clear, 60, 60)).toEqual([...WHITE, 255])
    // On the same white it looks as before, and on black no white ring is left.
    const again = over(clear, WHITE)
    for (let i = 0; i < again.data.length; i++)
      expect(Math.abs((again.data[i] as number) - (picture.data[i] as number))).toBeLessThan(5)
    const black = over(clear, [0, 0, 0])
    for (let x = 0; x < 22; x++) expect(Math.max(...at(black, x, 60).slice(0, 3)), String(x)).toBeLessThan(60)
  })
  it('clears every corner, though the drawing cuts them off from each other', () => {
    const stroke = new Stroke(full(60, 60, GOLD), DARK, true)
    stroke.block({ x: 25, y: 0, w: 10, h: 60 })
    const clear = seeThrough(stroke.result, true) as Raster
    expect([at(clear, 3, 30)[3], at(clear, 55, 30)[3], at(clear, 30, 30)[3]]).toEqual([0, 0, 255])
  })
  it('finds no background where there is none', () => {
    expect(flatBackground(ring(80))).toBeNull()
    expect(seeThrough(blank(20, 20), false)).toBeNull()
    const noise = full(30, 30, GOLD)
    for (let i = 0; i < 900; i++) noise.data.set([(i * 97) % 256, (i * 31) % 256, (i * 59) % 256], i * 4)
    expect(flatBackground(noise)).toBeNull()
  })
  it('makes a picture smaller by averaging, without a dark or pale rim', () => {
    const half = scaled(ring(120), 40, 40, false)
    for (let i = 0; i < 1600; i++) {
      const [r, g, b, a] = half.data.subarray(i * 4, i * 4 + 4) as unknown as [number, number, number, number]
      if (a > 20) expect(Math.abs(r - 28) + Math.abs(g - 22) + Math.abs(b - 38)).toBeLessThan(20)
    }
    const sum = (picture: Raster) =>
      picture.data.reduce((all, part, i) => (i % 4 === 3 ? all + part : all), 0)
    expect(sum(half) * 9).toBeCloseTo(sum(ring(120)), -4)
    expect(at(scaled(full(7, 5, GOLD), 3, 2, false), 2, 1)).toEqual([...GOLD, 255])
    expect(at(scaled(full(3, 3, GOLD), 30, 30, true), 29, 29)).toEqual([...GOLD, 255])
  })
  it('leans and lifts the second frame of a walk, about the feet', () => {
    const stroke = new Stroke(blank(120, 120), GOLD, false)
    stroke.line({ x: 60, y: 20 }, { x: 60, y: 100 }, 12)
    const step = stepOf(stroke.result, 4, { x: 60, y: 100 })
    expect(at(step, 60, 94)[3]).toBe(255)
    expect(at(step, 69, 20)[3]).toBe(255)
    expect(at(step, 53, 20)[3]).toBe(0)
    expect(coloursOf(step)).toEqual(['#f9cb4b'])
    // At the very top it cannot lift, and nothing is cut off.
    const tall = new Stroke(blank(120, 120), GOLD, false)
    tall.line({ x: 60, y: 7 }, { x: 60, y: 113 }, 12)
    const cover = (picture: Raster) =>
      picture.data.reduce((all, part, i) => (i % 4 === 3 ? all + part : all), 0)
    const leaning = stepOf(tall.result, 4, { x: 60, y: 113 })
    expect(cover(leaning) / cover(tall.result)).toBeGreaterThan(0.995)
    expect(at(leaning, 60, 20)[3]).toBe(0)
    const low = new Stroke(blank(16, 16), GOLD, true)
    low.block({ x: 4, y: 6, w: 5, h: 8 })
    expect(at(stepOf(low.result, 1, { x: 6, y: 14 }), 4, 4)).toEqual([...GOLD, 255])
    expect(at(stepOf(low.result, 1, { x: 6, y: 14 }), 4, 12)[3]).toBe(0)
  })
})

describe('the steadied line', () => {
  const run = (points: readonly Point[], calm: number) => {
    const line = steady({ ...(points[0] as Point), thick: 4 }, calm)
    return [...points.slice(1).flatMap((p) => line.move({ ...p, thick: 4 })), ...line.end()]
  }
  it('evens out trembling, and ends where the hand did', () => {
    const points = Array.from({ length: 80 }, (_, i) => ({ x: i * 3, y: 50 + (i % 2 ? 3 : -3) }))
    const steps = run(points, 9)
    const inside = steps.slice(20, -20)
    expect(Math.max(...inside.map(({ to }) => Math.abs(to.y - 50)))).toBeLessThan(1)
    expect(steps.at(-1)?.to).toMatchObject({ x: 237, y: 53 })
    expect(Math.max(...run(points, 0).map(({ to }) => Math.abs(to.y - 50)))).toBeGreaterThan(1)
  })
  it('is one line without gaps', () => {
    const steps = run(
      [
        { x: 0, y: 0 },
        { x: 40, y: 5 },
        { x: 60, y: 60 },
        { x: 0, y: 80 },
      ],
      9,
    )
    steps.slice(1).forEach(({ from }, i) => {
      expect(from).toBe(steps[i]?.to)
    })
  })
  it('rounds a corner of a fast hand', () => {
    const steps = run(
      [
        { x: 0, y: 0 },
        { x: 100, y: 0 },
        { x: 100, y: 100 },
      ],
      0,
    )
    for (const [i, { from, to }] of steps.entries()) {
      const next = steps[i + 1]?.to
      if (!next || i > steps.length - 4) continue
      const turn = Math.atan2(next.y - to.y, next.x - to.x) - Math.atan2(to.y - from.y, to.x - from.x)
      expect(Math.abs(turn)).toBeLessThan(0.3)
    }
  })
})

it('writes a PNG that holds the very pixels', async () => {
  const picture = fill(ring(50), { x: 25, y: 25 }, GOLD, false).picture
  const bytes = await pngOf(picture)
  expect(checkMedia(bytes, 'png')).toEqual({ ok: true, media: { type: 'image', width: 50, height: 50 } })
  const view = new DataView(bytes.buffer)
  const lines = inflateSync(bytes.subarray(41, 41 + view.getUint32(33)))
  for (let y = 0; y < 50; y++) {
    expect(lines[y * 201]).toBe(0)
    expect([...lines.subarray(y * 201 + 1, (y + 1) * 201)]).toEqual([
      ...picture.data.subarray(y * 200, (y + 1) * 200),
    ])
  }
})
