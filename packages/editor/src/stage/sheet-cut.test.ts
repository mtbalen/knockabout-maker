import { describe, expect, test } from 'vitest'
import {
  type Cut,
  cellOf,
  cornerOf,
  densityFor,
  detailWords,
  drawnIn,
  faultOf,
  guessCut,
  guessDiamond,
  guessDiamondCut,
  guessHeight,
  guessShape,
  isWrongSlant,
  lastDrawn,
  type Pixels,
  type Size,
  sizeInName,
  squareOf,
} from './sheet-cut.ts'

type Paint = (x: number, y: number, tile: number) => readonly [number, number, number, number] | null
/** A sheet whose cells are painted by a function of the place in the cell. Between the cells it is see-through. */
function sheet({ width, height }: Size, cut: Cut, cell: Size, paint: Paint): Pixels {
  const data = new Uint8ClampedArray(width * height * 4)
  for (let i = 0; i < cut.columns * cut.rows; i++) {
    const at = cornerOf(cut, cell, i)
    for (let y = 0; y < cell.height; y++)
      for (let x = 0; x < cell.width; x++)
        data.set(paint(x, y, i) ?? [0, 0, 0, 0], ((at.y + y) * width + at.x + x) * 4)
  }
  return { width, height, data }
}
const plain = (columns: number, rows: number): Cut => ({ columns, rows, margin: 0, spacing: 0 })
/** Colours that differ from cell to cell, with a little grain in each. */
const ground: Paint = (x, y, i) => [
  (i * 83) % 256,
  (i * 47 + 90) % 256,
  ((i * 131) % 256) ^ ((x * 7 + y * 3) % 9),
  255,
]
const ofSize = (columns: number, rows: number, size: number, paint = ground) =>
  sheet(
    { width: columns * size, height: rows * size },
    plain(columns, rows),
    { width: size, height: size },
    paint,
  )
/** A diamond twice as wide as high, with a block of `tall` pixels on it, `below` pixels above the bottom. */
const diamond =
  ({ width, height }: Size, tall: (tile: number) => number, below = 0, slant = 0.5): Paint =>
  (x, y, i) => {
    const half = (width * slant) / 2
    const reach = half * (1 - Math.abs(x + 0.5 - width / 2) / (width / 2))
    const middle = height - below - half
    return y + 0.5 >= middle - tall(i) - reach && y + 0.5 <= middle + reach ? [90, 140 + i, 60, 255] : null
  }

describe('how a picture is cut', () => {
  test('by its colours, when there is no gap', () => {
    for (const [columns, rows, size] of [
      [4, 2, 16],
      [8, 4, 32],
      [3, 3, 64],
      [5, 2, 48],
    ] as const)
      expect(guessCut(ofSize(columns, rows, size))).toEqual(plain(columns, rows))
  })
  test('the smallest size that fits, and not twice that', () => {
    // Every line is as clear as every other, so 32 and 64 look as good as 16.
    const board = ofSize(8, 8, 16, (_x, _y, i) =>
      (i + Math.floor(i / 8)) % 2 ? [20, 20, 20, 255] : [230, 230, 230, 255],
    )
    expect(guessCut(board)).toEqual(plain(8, 8))
  })
  test('also in a grainy picture, where the lines hardly stand out', () => {
    // Noise that is the same each time.
    const grain = (x: number, y: number, i: number) =>
      (Math.imul(x * 73 + y * 179 + i * 283, 2654435761) >>> 24) % 130
    const rough = ofSize(8, 8, 16, (x, y, i) => {
      const n = grain(x, y, i) + ((i + Math.floor(i / 8)) % 2 ? 0 : 125)
      return [n, n, n, 255]
    })
    expect(guessCut(rough)).toEqual(plain(8, 8))
  })
  test('by see-through lines, with a margin or without', () => {
    for (const cut of [
      { columns: 5, rows: 3, margin: 1, spacing: 1 },
      { columns: 4, rows: 4, margin: 0, spacing: 2 },
      { columns: 6, rows: 1, margin: 2, spacing: 2 },
    ]) {
      const side = (count: number) => count * 18 + (count - 1) * cut.spacing + 2 * cut.margin
      const picture = sheet(
        { width: side(cut.columns), height: side(cut.rows) },
        cut,
        { width: 18, height: 18 },
        ground,
      )
      expect(guessCut(picture)).toEqual(cut)
    }
  })
  test('with empty cells at the end', () => {
    const cut = { columns: 4, rows: 2, margin: 0, spacing: 1 }
    const picture = sheet({ width: 67, height: 33 }, cut, { width: 16, height: 16 }, (x, y, i) =>
      i % 4 === 3 ? null : ground(x, y, i),
    )
    expect(guessCut(picture)).toEqual(cut)
  })
  test('so that no drawing is cut through, when they stand apart', () => {
    const inside: Paint = (x, y, i) => (x > 4 && x < 28 - i && y > 6 && y < 30 ? [200, 40, 40, 255] : null)
    expect(guessCut(ofSize(4, 3, 32, inside))).toEqual(plain(4, 3))
  })
  test('as its name says', () => {
    expect(guessCut(ofSize(2, 2, 32), 'ground 16x16')).toEqual(plain(4, 4))
    expect(sizeInName('tiles_1920x1080', { width: 64, height: 64 })).toBeNull()
    expect(sizeInName('tiles_30x30', { width: 64, height: 64 })).toBeNull()
  })
  test('a plain strip is a row of squares, and one odd picture is one tile', () => {
    expect(guessCut(ofSize(4, 1, 20, () => [9, 9, 9, 255]))).toEqual(plain(4, 1))
    const odd = sheet({ width: 50, height: 37 }, plain(1, 1), { width: 50, height: 37 }, ground)
    expect(guessCut(odd)).toEqual(plain(1, 1))
  })
  test('diamonds, though they touch, and blocks taller than wide', () => {
    for (const size of [
      { width: 64, height: 32 },
      { width: 64, height: 64 },
      { width: 32, height: 48 },
    ]) {
      const tall = (i: number) => (i % 2) * (size.height - size.width / 2)
      const picture = sheet(
        { width: size.width * 4, height: size.height * 2 },
        plain(4, 2),
        size,
        diamond(size, tall),
      )
      expect(guessDiamondCut(picture)).toEqual(plain(4, 2))
    }
  })
})

describe('what is in a cell', () => {
  test('nothing, some of it, or all; and empty ones at the end do not count', () => {
    const paint: Paint = (x, y, i) => (i === 0 || (i === 2 && x >= 3 && y < 5) ? [1, 2, 3, 255] : null)
    const drawn = drawnIn(ofSize(4, 1, 8, paint), plain(4, 1))
    expect(drawn.map(({ box }) => box)).toEqual([
      { x0: 0, y0: 0, x1: 8, y1: 8 },
      null,
      { x0: 3, y0: 0, x1: 8, y1: 5 },
      null,
    ])
    expect(drawn.map(({ isFull }) => isFull)).toEqual([true, false, false, false])
    expect(lastDrawn(drawn)).toBe(3)
    expect(drawn.map((each) => guessShape(each, true))).toEqual(['full', 'open', 'open', 'open'])
    expect(drawn.map((each) => guessShape(each, false))).toEqual(['open', 'open', 'open', 'open'])
  })
  test('a diamond with its foot, its slant, and what stands on it', () => {
    const cell = { width: 64, height: 80 }
    const picture = (below: number, slant?: number) =>
      sheet(
        { width: 128, height: 80 },
        plain(2, 1),
        cell,
        diamond(cell, (i) => i * 32, below, slant),
      )
    const drawn = drawnIn(picture(12), plain(2, 1))
    const found = guessDiamond(drawn, cell)
    expect(found.width).toBe(64)
    expect(found.below).toBe(12)
    expect(isWrongSlant(found)).toBe(false)
    const tile = { width: 64, height: 32 }
    expect(drawn.map((each) => guessHeight(each, cell, found, tile))).toEqual([0, 32])
    // In a scene with smaller diamonds the block is smaller too.
    const small = { width: 32, height: 16 }
    expect(drawn.map((each) => guessHeight(each, cell, found, small))).toEqual([0, 16])
    expect(isWrongSlant(guessDiamond(drawnIn(picture(0, 0.75), plain(2, 1)), cell))).toBe(true)
  })
})

describe('its size in the game', () => {
  test('is a whole number, for the usual tiles of a scene', () => {
    const uneven: string[] = []
    for (let pixels = 1; pixels <= 512; pixels++)
      for (const units of [8, 16, 20, 24, 32, 40, 48, 64, 72, 80, 96, 128])
        if (pixels / densityFor(pixels, units) !== units) uneven.push(`${pixels} for ${units}`)
    expect(uneven).toEqual([])
  })
  test('goes by the square of the ground: a diamond is twice as wide', () => {
    const tile = { width: 32, height: 24 }
    expect(squareOf({ kind: 'flat', tile })).toEqual(tile)
    expect(squareOf({ kind: 'isometric', tile } as Parameters<typeof squareOf>[0])).toEqual({
      width: 64,
      height: 32,
    })
  })
  test('has a word', () => {
    expect(detailWords(0.5, false)).toBe('Soft')
    expect(detailWords(0.5, true)).toBe('Large pixels')
    expect(detailWords(4, false)).toBe('Sharp')
    expect(detailWords(8, false)).toBe('More detail than needed')
  })
  test('says what is wrong with a cut', () => {
    const picture = { width: 2048, height: 64 }
    expect(cellOf(picture, { columns: 2, rows: 1, margin: 1, spacing: 2 })).toEqual({
      width: 1022,
      height: 62,
    })
    expect(faultOf(picture, plain(64, 2), 1)).toBeNull()
    expect(faultOf(picture, { ...plain(4, 1), margin: 40 }, 1)).toMatch(/no room/)
    expect(faultOf(picture, plain(64, 32), 1)).toBe('That is 2048 tiles, and 1024 is the most.')
    expect(faultOf(picture, plain(1, 1), 1)).toMatch(/2048 by 64 pixels/)
    expect(faultOf(picture, plain(64, 2), 17)).toMatch(/too small or too large/)
  })
})
