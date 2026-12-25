// Pictures: size, density, pages, seams, sharpness, and the pixel mode.
import { type Block, encodeCells, type Scene, type TileMap, type Tileset } from '@knockabout/model'
import { layer } from './art.ts'
import { bleedAt } from './bleed.ts'
import { type Drawing, room, solid } from './room.ts'
import {
  BACK,
  BLACK,
  BLUE,
  bounds,
  count,
  css,
  far,
  GREEN,
  is,
  ok,
  play,
  RED,
  type Rgb,
  type Shot,
  shows,
  WHITE,
  wait,
  worldOf,
} from './shot.ts'
import { counts, pageSizes, pagesMB } from './watch-gl.ts'

const FLAT_16 = { view: { kind: 'flat' as const, tile: { width: 16, height: 16 } } }
const checks = (side: number): Drawing => [
  side,
  side,
  (pen) => {
    for (let y = 0; y < side; y++)
      for (let x = 0; x < side; x++) {
        pen.fillStyle = (x + y) % 2 ? css(BLACK) : css(WHITE)
        pen.fillRect(x, y, 1, 1)
      }
  },
]
export const stripes = (width: number, height: number): Drawing => [
  width,
  height,
  (pen) => {
    pen.fillStyle = css(WHITE)
    pen.fillRect(0, 0, width, height)
    pen.fillStyle = css(BLACK)
    for (let x = 0; x < width; x += 2) pen.fillRect(x, 0, 1, height)
  },
]
export const setOf = (more: Partial<Tileset> = {}): Tileset => ({
  ...{ id: 'u_set', name: 'Set', image: 'a_set', view: 'flat', tileWidth: 16, tileHeight: 16, margin: 0 },
  ...{ spacing: 0, tiles: Array.from({ length: 4 }, () => ({ shape: 'open' as const, height: 0 })), ...more },
})
export const mapOf = (cell: (i: number) => number, columns = 60, rows = 40, more = {}) =>
  layer('l_main', {
    tiles: {
      ...{ tileset: 'u_set', columns, rows },
      cells: encodeCells(Array.from({ length: columns * rows }, (_, i) => cell(i))),
    },
    ...more,
  })
/** Four tiles in a row, each one colour. */
export const fourTiles = (side: number): Drawing => [
  side * 4,
  side,
  (pen) => {
    ;[RED, GREEN, WHITE, BLUE].forEach((colour, i) => {
      pen.fillStyle = css(colour)
      pen.fillRect(i * side, 0, side, side)
    })
  },
]
/** The least and most red in one row of a shot. */
const spread = (shot: Shot, y: number, x0: number, x1: number) => {
  let [least, most] = [255, 0]
  for (let x = x0; x < x1; x++) {
    const [r] = shot.at(x, y)
    least = Math.min(least, r)
    most = Math.max(most, r)
  }
  return most - least
}
const sameAll = (what: string, shot: Shot, colour: Rgb) => {
  for (let y = 2; y < shot.height - 2; y++)
    for (let x = 2; x < shot.width - 2; x++) shows(shot, x, y, colour, what)
}

export const pictures = {
  'a picture lies where its anchor says, at any size of canvas': async () => {
    const { doc, files } = await room({
      pictures: { red: solid(40, 20, RED) },
      looks: { red: { anchor: { x: 10, y: 20 } } },
      copies: [{ id: 'c_red', x: 100, y: 80 }],
    })
    for (const k of [1, 2, 3]) {
      const game = await play(doc, files, { width: 320 * k, height: 180 * k })
      is(`${k} times`, bounds(game.draw(), RED), [90 * k, 60 * k, 130 * k, 80 * k])
      is('missing', game.missing, [])
      game.end()
    }
  },
  'the same drawing covers the same place at every density': async () => {
    const { doc, files } = await room({
      pictures: {
        red: solid(20, 12, RED),
        green: solid(40, 24, GREEN),
        blue: solid(80, 48, BLUE),
        white: solid(10, 6, WHITE),
      },
      looks: { green: { density: 2 }, blue: { density: 4 }, white: { density: 0.5 } },
      copies: ['red', 'green', 'blue', 'white'].map((name, i) => ({
        id: `c_${name}`,
        x: 20 + i * 60,
        y: 40,
      })),
    })
    for (const k of [1, 2]) {
      const game = await play(doc, files, { width: 320 * k, height: 180 * k })
      const shot = game.draw()
      ;[RED, GREEN, BLUE, WHITE].forEach((colour, i) => {
        const x = 20 + i * 60
        // Drawn pixels enlarged four times have soft edges.
        if (colour !== WHITE || k === 1)
          is(`${css(colour)} at ${k}`, bounds(shot, colour), [x * k, 40 * k, (x + 20) * k, 52 * k])
        shows(shot, (x + 10) * k, 46 * k, colour, 'inside', 0)
      })
      game.end()
    }
  },
  'see-through pixels mix with what is behind them, without a dark edge': async () => {
    const half: Drawing = [
      40,
      40,
      (pen) => {
        pen.fillStyle = 'rgba(255, 255, 255, 0.5)'
        pen.fillRect(0, 0, 40, 40)
      },
    ]
    const { doc, files } = await room({ pictures: { half }, copies: [{ id: 'c_half', x: 50, y: 50 }] })
    const shot = (await play(doc, files)).draw()
    shows(shot, 70, 70, [144, 160, 176], 'the middle', 3)
    for (let x = 45; x < 95; x++) ok(`no dark edge at ${x}`, shot.at(x, 70)[0] >= BACK[0] - 2)
  },
  'nothing beside a frame on its sheet, or on its page, shows round it': async () => {
    const sheet: Drawing = [
      96,
      32,
      (pen) => {
        ;[GREEN, RED, GREEN].forEach((colour, i) => {
          pen.fillStyle = css(colour)
          pen.fillRect(i * 32, 0, 32, 32)
        })
      },
    ]
    const { doc, files } = await room({
      pictures: { sheet, green: solid(32, 32, GREEN), blue: solid(32, 32, BLUE) },
      looks: { sheet: { facings: [{ frames: [{ image: 'a_sheet', x: 32, y: 0, w: 32, h: 32 }] }] } },
      copies: [1, 0.83, 0.61, 0.37, 0.24].map((size, i) => ({
        ...{ id: `c_sheet_${i}`, x: 20.3 + i * 50, y: 40.6, size: size * 100, angle: i * 7 },
      })),
    })
    for (const k of [1, 1.7]) {
      const game = await play(doc, files, { width: 320 * k, height: 180 * k })
      const shot = game.draw()
      let reds = 0
      for (let y = 0; y < shot.height; y++)
        for (let x = 0; x < shot.width; x++) {
          const [r, g, b] = shot.at(x, y)
          if (r > 200) reds++
          // Between red and the background: never greener or bluer than the background.
          ok(`${css([r, g, b])} at ${x}, ${y}`, g <= BACK[1] + 3 && b <= BACK[2] + 3)
        }
      ok('there is red', reds > 1000)
      game.end()
    }
  },
  'neighbours packed as close as they may be do not show, down to a fifth of the size': async () => {
    const shares = [1, 0.75, 0.5, 0.49, 0.3, 0.25, 0.2]
    const none = Object.fromEntries(shares.map((share) => [share, 0]))
    is('as they are', await bleedAt(shares), none)
    is('flashing, as a silhouette', await bleedAt(shares, true), none)
    // Kept at half size, because this canvas shows no more.
    is('at half size', await bleedAt(shares, false, 224, 4, 2), none)
  },
  'a missing or broken picture becomes a checkerboard and is named': async () => {
    const { doc, files } = await room({
      pictures: {
        gone: solid(32, 32, RED),
        text: new Blob(['not a picture']),
        torn: new Blob([new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 1, 2, 3, 4])]),
        fine: solid(32, 32, GREEN),
      },
      copies: ['gone', 'text', 'torn', 'fine'].map((name, i) => ({ id: `c_${name}`, x: 10 + i * 40, y: 10 })),
    })
    delete files.a_gone
    const game = await play(doc, files)
    is('missing', [...game.missing].sort(), ['a_gone', 'a_text', 'a_torn'])
    const shot = game.draw()
    for (const x of [10, 50, 90]) {
      shows(shot, x + 4, 14, [255, 64, 192], 'pink')
      shows(shot, x + 12, 14, [32, 32, 32], 'dark')
      shows(shot, x + 12, 22, [255, 64, 192], 'pink')
      shows(shot, x + 28, 38, [255, 64, 192], 'the last square')
      shows(shot, x + 34, 14, BACK, 'beyond it')
    }
    shows(shot, 140, 20, GREEN, 'the one that is fine')
  },
  'square tiles meet without a line between them, wherever the camera is': async () => {
    for (const kind of ['smooth', 'pixel'] as const)
      for (const side of [16, 32]) {
        const { doc, files } = await room({
          pictures: { set: fourTiles(side) },
          layers: [mapOf(() => 1)],
          scene: FLAT_16,
          doc: {
            picture: kind,
            tilesets: [setOf({ tileWidth: side, tileHeight: side, density: side / 16 })],
          },
        })
        for (const k of [0.75, 1, 1.37, 2, 2.61]) {
          const game = await play(doc, files, { width: 320 * k, height: 180 * k })
          for (const [x, y] of [
            [160, 90],
            [231.37, 140.81],
            [300.5, 199.25],
          ] as const) {
            Object.assign(game.world, { camera: { x, y }, cameraSnap: true })
            sameAll(`${kind} ${side} at ${k}, ${x}`, game.draw(), RED)
          }
          game.end()
        }
      }
  },
  'a tile is exactly where it belongs, and where it is clear one sees through it': async () => {
    // The first is red. The second is green on its left half, and clear on its right.
    const halves: Drawing = [
      64,
      16,
      (pen) => {
        pen.fillStyle = css(RED)
        pen.fillRect(0, 0, 16, 16)
        pen.fillStyle = css(GREEN)
        pen.fillRect(16, 0, 8, 16)
      },
    ]
    for (const picture of ['smooth', 'pixel'] as const) {
      const { doc, files } = await room({
        pictures: { set: halves },
        layers: [mapOf((i) => (i % 2 === 0 ? 1 : 2))],
        scene: FLAT_16,
        doc: { picture, tilesets: [setOf()] },
      })
      const shot = (await play(doc, files)).draw()
      const row = Array.from({ length: 32 }, (_, x) => {
        const seen = shot.at(64 + x, 70)
        return far(seen, RED) < 9 ? 'r' : far(seen, GREEN) < 9 ? 'g' : far(seen, BACK) < 9 ? '.' : '?'
      }).join('')
      is(picture, row, `${'r'.repeat(16)}${'g'.repeat(8)}${'.'.repeat(8)}`)
    }
  },
  'tiles show the picture they name, and empty cells show nothing': async () => {
    const { doc, files } = await room({
      pictures: { set: fourTiles(16) },
      layers: [mapOf((i) => [0, 1, 2, 3, 4, 9][i % 6] as number)],
      scene: FLAT_16,
      doc: { tilesets: [setOf()] },
    })
    const shot = (await play(doc, files)).draw()
    ;[BACK, RED, GREEN, WHITE, BLUE, BACK].forEach((colour, i) => {
      shows(shot, i * 16 + 1, 1, colour, `cell ${i}`)
      shows(shot, i * 16 + 14, 14, colour, `cell ${i}`)
    })
  },
  'in a flat scene the highest block of a cell is drawn over its ground': async () => {
    const map = mapOf(() => 1)
    const blocks: Block[] = [
      [2, 2, 0, 2],
      [2, 2, 16, 3],
      [2, 2, 40, 4],
      [4, 2, 0, 3],
    ]
    const { doc, files } = await room({
      pictures: { set: fourTiles(16) },
      layers: [{ ...map, tiles: { ...(map.tiles as TileMap), blocks } }],
      scene: FLAT_16,
      doc: { tilesets: [setOf()] },
    })
    const shot = (await play(doc, files)).draw()
    // Tiles 1 to 4 are red, green, white and blue.
    shows(shot, 2 * 16 + 8, 2 * 16 + 8, BLUE, 'the highest of three')
    shows(shot, 4 * 16 + 8, 2 * 16 + 8, WHITE, 'the only one')
    shows(shot, 3 * 16 + 8, 2 * 16 + 8, RED, 'the ground between them')
    is('nothing of those below', count(shot, GREEN, 9), 0)
  },
  'margin and spacing of a tile set are left out': async () => {
    const set: Drawing = [
      45,
      45,
      (pen) => {
        pen.fillStyle = '#ff00ff'
        pen.fillRect(0, 0, 45, 45)
        ;[RED, GREEN, WHITE, BLUE].forEach((colour, i) => {
          pen.fillStyle = css(colour)
          pen.fillRect(5 + (i % 2) * 19, 5 + Math.floor(i / 2) * 19, 16, 16)
        })
      },
    ]
    const { doc, files } = await room({
      pictures: { set },
      layers: [mapOf((i) => (i % 4) + 1)],
      scene: FLAT_16,
      doc: { tilesets: [setOf({ margin: 5, spacing: 3 })] },
    })
    const shot = (await play(doc, files)).draw()
    ;[RED, GREEN, WHITE, BLUE].forEach((colour, i) => {
      for (const [x, y] of [
        [0, 0],
        [15, 0],
        [0, 15],
        [15, 15],
        [8, 8],
      ] as const)
        shows(shot, i * 16 + x, y, colour, `tile ${i}`)
    })
  },
  'the camera brings more of a large map': async () => {
    const wide = 500
    const { doc, files } = await room({
      pictures: { set: fourTiles(16) },
      // A colour for each block of 32 columns, so that a chunk in the wrong place shows.
      layers: [mapOf((i) => (Math.floor((i % wide) / 32) % 4) + 1, wide, 200)],
      scene: { ...FLAT_16, width: wide * 16, height: 3200 },
      doc: { tilesets: [setOf()] },
    })
    const game = await play(doc, files)
    const colours = [RED, GREEN, WHITE, BLUE]
    for (const x of [160, 512, 1024, 4000, 7840, 512]) {
      Object.assign(game.world, { camera: { x, y: 1600 }, cameraSnap: true })
      const shot = game.draw()
      for (const at of [2, 100, 200, 317]) {
        const column = Math.floor((x - 160 + at) / 16)
        shows(shot, at, 90, colours[Math.floor(column / 32) % 4] as Rgb, `camera ${x}`)
      }
    }
  },
  'a changed map is drawn again after a live edit': async () => {
    const make = (cell: (i: number) => number) =>
      room({
        pictures: { set: fourTiles(16) },
        layers: [mapOf(cell)],
        scene: FLAT_16,
        doc: { tilesets: [setOf()] },
      })
    const { doc, files } = await make(() => 1)
    const game = await play(doc, files)
    shows(game.draw(), 100, 100, RED)
    const next = (await make((i) => (i === 0 ? 1 : 2))).doc
    await game.picture.load(next, { get: async (id) => files[id] as Blob })
    game.world = worldOf(next)
    const shot = game.draw()
    shows(shot, 8, 8, RED, 'the cell left alone')
    shows(shot, 100, 100, GREEN, 'the cells changed')
  },
  'painting a few cells changes them, though the tiles are the same': async () => {
    const { doc, files } = await room({
      pictures: { set: fourTiles(16) },
      layers: [mapOf(() => 1)],
      scene: FLAT_16,
      doc: { tilesets: [setOf()] },
    })
    const game = await play(doc, files)
    shows(game.draw(), 100, 100, RED)
    // As the editor does it: all that has not changed is the same object as before.
    const [scene] = doc.scenes as [Scene]
    const next = { ...doc, scenes: [{ ...scene, layers: [mapOf((i) => (i === 0 ? 1 : 2))] }] }
    await game.picture.load(next, { get: async (id) => files[id] as Blob })
    game.world = worldOf(next)
    const shot = game.draw()
    shows(shot, 8, 8, RED, 'the cell left alone')
    shows(shot, 100, 100, GREEN, 'the cells changed')
  },
  'parts of a map that have left the view are not drawn': async () => {
    const { doc, files } = await room({
      pictures: { set: fourTiles(16) },
      layers: [mapOf(() => 1, 200, 200)],
      scene: { ...FLAT_16, width: 3200, height: 3200 },
      doc: { tilesets: [setOf()] },
    })
    const game = await play(doc, files)
    const drawsAt = (x: number, y: number) => {
      Object.assign(game.world, { camera: { x, y }, cameraSnap: true })
      game.draw()
      counts.draws = 0
      shows(game.draw(), 100, 100, RED)
      return counts.draws
    }
    const first = drawsAt(250, 250)
    ok('something is drawn', first > 0)
    for (const [x, y] of [
      [1000, 250],
      [250, 1800],
      [1800, 1800],
    ] as const)
      drawsAt(x, y)
    is('draws, back where it began', drawsAt(250, 250), first)
  },
  'a picture shrunk by less than half keeps its fine lines': async () => {
    // At 0.65 of its size the usual choice is the half-size picture, where these stripes are plain grey.
    const { doc, files } = await room({
      pictures: { lines: stripes(256, 64), set: stripes(64, 32) },
      looks: { lines: { density: 2 } },
      copies: [{ id: 'c_lines', x: 10, y: 10 }],
      layers: [mapOf((i) => (i >= 40 ? 1 : 0), 8, 8)],
      scene: FLAT_16,
      doc: {
        tilesets: [
          setOf({ tileWidth: 32, tileHeight: 32, density: 2, tiles: [{ shape: 'open', height: 0 }] }),
        ],
      },
    })
    const k = 1.3
    const shot = (await play(doc, files, { width: 320 * k, height: 180 * k })).draw()
    const sprite = spread(shot, 25 * k, 20 * k, 120 * k)
    const tiles = spread(shot, 100 * k, 10, 120 * k)
    ok(`sprite: ${sprite}`, sprite > 120)
    ok(`tiles: ${tiles}`, tiles > 120)
  },
  'lines far too fine to show become grey instead of glittering': async () => {
    const { doc, files } = await room({
      pictures: { lines: stripes(256, 256) },
      copies: [{ id: 'c_lines', x: 10, y: 10, size: 23 }],
    })
    const much = spread((await play(doc, files)).draw(), 30, 15, 60)
    ok(`spread ${much}`, much < 40)
  },
  'on a small screen fine pictures take a fraction of the memory': async () => {
    const { doc, files } = await room({
      pictures: { big: solid(1200, 1200, RED) },
      looks: { big: { density: 8 } },
      copies: [{ id: 'c_big', x: 10, y: 10 }],
    })
    const at = async (k: number) => {
      const game = await play(doc, files, { width: 320 * k, height: 180 * k })
      const shot = game.draw()
      is(`size at ${k}`, bounds(shot, RED), [10 * k, 10 * k, 160 * k, 160 * k])
      const [mb, page] = [pagesMB(), Math.max(...pageSizes().map(({ width }) => width))]
      game.end()
      return { mb, page }
    }
    const small = await at(1)
    const large = await at(4)
    ok(`small ${small.page}`, small.page < 400)
    ok(`large ${large.page}`, large.page >= 600 && large.page < 1300)
    ok(`memory ${small.mb} and ${large.mb}`, small.mb * 3 < large.mb)
    ok(`everything let go: ${pagesMB()}`, pagesMB() < 0.1)
  },
  'a canvas that grows gets finer pictures once it is steady': async () => {
    const { doc, files } = await room({
      pictures: { lines: stripes(1024, 128) },
      looks: { lines: { density: 8 } },
      copies: [{ id: 'c_lines', x: 10, y: 10 }],
    })
    const game = await play(doc, files)
    game.draw()
    const before = pagesMB()
    game.canvas.style.width = '1280px'
    game.canvas.style.height = '720px'
    await wait(60)
    is('the canvas follows', [game.canvas.width, game.canvas.height], [1280, 720])
    ok('not at once', pagesMB() === before)
    await wait(700)
    ok(`later: ${before} to ${pagesMB()}`, pagesMB() > before * 2.5)
    // Lines this fine are grey.
    ok('and it is drawn', count(game.draw(), [128, 128, 128]) > 400 * 50)
  },
  'a pixel project shows square pixels, all of one size': async () => {
    const { doc, files } = await room({
      pictures: { checks: checks(16) },
      copies: [{ id: 'c_checks', x: 20, y: 20 }],
      doc: { picture: 'pixel' },
    })
    for (const k of [1, 2, 3]) {
      const game = await play(doc, files, { width: 320 * k, height: 180 * k })
      const shot = game.draw()
      for (let y = 0; y < 16 * k; y++)
        for (let x = 0; x < 16 * k; x++) {
          const dark = (Math.floor(x / k) + Math.floor(y / k)) % 2 === 1
          shows(shot, 20 * k + x, 20 * k + y, dark ? BLACK : WHITE, `at ${k}`, 0)
        }
      game.end()
    }
    // Between whole numbers only the edges of pixels are mixed, and all alike.
    const shot = (await play(doc, files, { width: 800, height: 450 })).draw()
    for (let y = 0; y < 16; y++)
      for (let x = 0; x < 16; x++)
        shows(shot, (20.5 + x) * 2.5, (20.5 + y) * 2.5, (x + y) % 2 ? BLACK : WHITE, 'at 2.5', 40)
  },
  'a pixel project mixes no colours in a Copy that is enlarged and turned': async () => {
    const { doc, files } = await room({
      pictures: { board: checks(16) },
      looks: { board: { anchor: { x: 8, y: 8 } } },
      copies: [{ id: 'c_board', x: 160, y: 90, size: 330, angle: 30 }],
      doc: { picture: 'pixel' },
    })
    const shot = (await play(doc, files)).draw()
    let mixed = 0
    // A square of 24 that lies well inside the turned picture.
    for (let y = 78; y < 102; y++)
      for (let x = 148; x < 172; x++) {
        const at = (y * shot.width + x) * 4
        const [r = 0] = shot.data.subarray(at, at + 1)
        if (r !== 0 && r !== 255) mixed++
      }
    is('mixed', mixed, 0)
    ok('and there are both', count(shot, WHITE, 0) > 300 && count(shot, BLACK, 0) > 300)
  },
  'a turned Copy in a pixel project does not shimmer when it moves by less than a pixel': async () => {
    const turned = await room({
      pictures: { board: checks(16) },
      looks: { board: { anchor: { x: 8, y: 8 } } },
      copies: [{ id: 'c_board', x: 160, y: 90, size: 330, angle: 30 }],
      doc: { picture: 'pixel' },
    })
    const board = await play(turned.doc, turned.files)
    const still = board.draw()
    for (const [x, y] of [
      [159.7, 90.3],
      [160.4, 89.6],
    ] as const) {
      Object.assign(board.copy('c_board'), { x, y, snap: true })
      const moved = board.draw()
      ok(
        `a turned Copy at ${x}`,
        moved.data.every((n, i) => n === still.data[i]),
      )
    }
    board.end()
  },
  'a pixel project keeps things on whole pixels of the view': async () => {
    const { doc, files } = await room({
      pictures: { red: solid(10, 10, RED) },
      copies: [{ id: 'c_red', x: 20.4, y: 30.7 }],
      doc: { picture: 'pixel' },
    })
    const game = await play(doc, files, { width: 960, height: 540 })
    is('rounded', bounds(game.draw(), RED, 0), [60, 93, 90, 123])
    Object.assign(game.world, { camera: { x: 160.4, y: 90.7 }, cameraSnap: true })
    is('after the camera', bounds(game.draw(), RED, 0), [60, 90, 90, 120])
    game.end()
    const smooth = await play({ ...doc, picture: 'smooth' }, files, { width: 960, height: 540 })
    is('a smooth one does not round', bounds(smooth.draw(), RED, 100), [61, 92, 91, 122])
  },
  'a scene has its own pictures, and the old one stays until they are there': async () => {
    const { doc, files } = await room({
      pictures: { red: solid(40, 40, RED), green: solid(40, 40, GREEN) },
      copies: [{ id: 'c_red', x: 20, y: 20 }],
    })
    const [one] = doc.scenes as [(typeof doc.scenes)[0]]
    const layers = [layer('l_two')]
    const copies = [{ id: 'c_green', thing: 't_green', layer: 'l_two', x: 100, y: 20 }]
    const two = { ...one, id: 's_two', layers, copies, background: '#ffffff' }
    const game = await play({ ...doc, scenes: [one, two] }, files)
    ok('the first', count(game.draw(), RED) === 1600)
    game.world.request = { kind: 'go', scene: 's_two' }
    game.step()
    is('scene', game.world.scene, 's_two')
    game.draw()
    await wait(400)
    const after = game.draw()
    shows(after, 30, 30, WHITE, 'after')
    is('green', bounds(after, GREEN), [100, 20, 140, 60])
    is('no pages left over', pageSizes().length, 1)
  },
  'black is black': async () => {
    const { doc, files } = await room({
      pictures: { black: solid(8, 8, BLACK) },
      copies: [{ id: 'c_black', x: 9, y: 9 }],
    })
    ok('exact', far((await play(doc, files)).draw().at(12, 12), BLACK) === 0)
  },
}
