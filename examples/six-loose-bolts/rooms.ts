// The rooms, as maps of ground squares, and what the maps turn into: tiles, blocks and Copies. North is up.
import { type Block, type CopyPlacement, encodeCells, type Layer, type Scene } from '@knockabout/model'

export const SQUARE = 32
export const VIEW = { width: 480, height: 270 }
/** In the Press Room, in percent, so that Tansy and the Baler are both in view. */
export const FIGHT_ZOOM = 80

/**
 * T Tansy, S and s Sweeper, f Flinger, m Magpie, p Pallet, C two Crates, + Cell, a Arrow, # wall.
 * X is the Shutter, in the inner of two rows of wall, with the Exit in its square. Nothing tall stands within three
 * squares south or east of it. Magpies fly rounds of three squares west and south, which must be free of Crates.
 */
const YARD = `
##################
###############X##
#..............a.#
#..............a.#
#..pp..s.......a.#
#..pp............#
#.+.......CC..f..#
#.........CC.....#
#....S....CC.....#
#............p.m.#
#T.......C...p...#
#........C...p...#
#........C.s.....#
##################`
/** Two halves, joined by a gap in a wall of Crates. */
const HALL = `
########################
###################X####
#+.........C.......a..+#
#..........C.......a...#
#.......f..C....m..a...#
#...s......C...........#
#..........C...........#
#......C.....p.......f.#
#......C.....p..s......#
#..pp......C...........#
#.....s....C.........m.#
#..........C......p....#
#..........C......p....#
#T.........C..s........#
#..........C..........+#
########################`
/** The Baler goes to and fro along the north wall. The upper half stays empty, so that all it does can be seen. */
const PRESS = `
################
#..............#
#..............#
#..............#
#..............#
#..............#
#..............#
#..............#
#..............#
#..p........p..#
#..............#
#..............#
#+...p....p...+#
#C............C#
#......T.......#
################`

interface Spot {
  x: number
  y: number
}
export interface Room {
  columns: number
  rows: number
  found(letter: string): Spot[]
  /** The Copies for each place where the letter is. */
  put(thing: string, letter: string, more?: Partial<CopyPlacement>): Omit<CopyPlacement, 'id'>[]
  scene(name: string, more: Pick<Scene, 'copies' | 'rules' | 'music'>): Scene
}
export const on = (
  layer: string,
  thing: string,
  x: number,
  y: number,
  more: Partial<CopyPlacement> = {},
) => ({
  ...{ thing, layer, x, y, ...more },
})
export const mark = (name: string, x: number, y: number) =>
  on('l_floor', `t_mark_${name}`, x * SQUARE, y * SQUARE)
export const copies = (list: Omit<CopyPlacement, 'id'>[], scene: string): CopyPlacement[] =>
  list.map((copy, i) => ({ id: `c_${scene}_${i + 1}`, ...copy }))
export const layer = (id: string, name: string, more: Partial<Layer> = {}): Layer => ({
  ...{ id, name, fixed: false, parallax: { x: 1, y: 1 }, opacity: 100, visible: true, ...more },
})

/** `floor` says which tile lies in a square, by row: 1 plain, 2 paved, 3 and 4 broken, 5 stained. */
function makeRoom(id: string, map: string, floor: (column: number, row: number) => number): Room {
  const lines = map.trim().split('\n')
  const [columns, rows] = [lines[0]!.length, lines.length]
  const squares = <T>(make: (mark: string, column: number, row: number) => T[]): T[] =>
    lines.flatMap((line, row) => [...line].flatMap((mark, column) => make(mark, column, row)))
  const found = (letter: string) =>
    squares((mark, column, row) =>
      mark === letter ? [{ x: (column + 0.5) * SQUARE, y: (row + 0.5) * SQUARE }] : [],
    )
  const walls = (near: boolean) =>
    squares((mark, column, row): Block[] =>
      mark === '#' && (row === rows - 1 || column === columns - 1) === near ? [[column, row, 0, 1]] : [],
    )
  /** They are blocks, not Things, so that a stack fades as one when it hides Tansy or a bolt. */
  const stacks = squares((mark, column, row) =>
    mark === 'C' ? [0, 32].map((at): Block => [column, row, at, 1]) : [],
  )
  const tiles = (tileset: string, cells: number[], blocks: Block[] = []) => ({
    tiles: { tileset, columns, rows, cells: encodeCells(cells), blocks },
  })
  const nothing = squares(() => [0])
  /** An id belongs to one layer of the whole project, and the rooms have the same layers. */
  const own = (layer: string) => `${layer}_${id.slice(2)}`
  return {
    ...{ columns, rows, found },
    put: (thing, letter, more = {}) =>
      found(letter).map((at) => ({ thing, layer: 'l_yard', ...at, ...more })),
    scene: (name, { copies, ...more }) => ({
      ...{ id, name, width: columns * SQUARE, height: rows * SQUARE },
      view: { kind: 'isometric', tile: { width: SQUARE, height: SQUARE } },
      background: '#1c1626',
      layers: [
        layer(
          'l_floor',
          'Floor',
          tiles(
            'u_floor',
            squares((_, column, row) => [floor(column, row)]),
          ),
        ),
        layer('l_yard', 'Room', tiles('u_wall', nothing, walls(false))),
        layer('l_crates', 'Crates', tiles('u_crate', nothing, stacks)),
        layer('l_near', 'Near walls', tiles('u_wall_near', nothing, walls(true))),
        layer('l_display', 'Display', { fixed: true }),
      ].map((each) => ({ ...each, id: own(each.id) })),
      copies: copies.map((copy) => ({ ...copy, layer: own(copy.layer) })),
      ...{ values: [], useSharedRules: true, cameraStart: found('T')[0]!, fadeFor: ['t_tansy', 't_loose'] },
      ...more,
    }),
  }
}

/** Mostly plain, with a few old stones. */
export const yard = makeRoom('s_yard', YARD, (column, row) => {
  if (row >= 10 && column >= 8 && column <= 11) return 2
  if (row >= 5 && row <= 6 && column >= 1 && column <= 3) return 2
  const old: Record<string, number> = { '5,3': 3, '13,4': 4, '8,5': 5, '15,11': 3, '4,12': 4, '12,8': 5 }
  return old[`${column},${row}`] ?? 1
})
/** A paved way leads from the start, through the gap, to the door. */
export const hall = makeRoom('s_hall', HALL, (column, row) => {
  if (row >= 7 && row <= 8 && column >= 9 && column <= 19) return 2
  if (row >= 2 && row <= 6 && column >= 18 && column <= 19) return 2
  const old: Record<string, number> = {
    '4,4': 3,
    '8,11': 4,
    '3,7': 5,
    '14,3': 3,
    '21,13': 4,
    '15,11': 5,
    '6,13': 3,
  }
  return old[`${column},${row}`] ?? 1
})
/** Paved where the Baler goes, and where whoever fights it stands. */
export const press = makeRoom('s_press', PRESS, (column, row) => {
  if (row <= 2) return 2
  if (row >= 5 && row <= 7 && column >= 5 && column <= 10) return 2
  const old: Record<string, number> = {
    '3,4': 5,
    '12,4': 3,
    '2,7': 4,
    '13,8': 5,
    '7,10': 3,
    '10,13': 4,
    '4,12': 5,
  }
  return old[`${column},${row}`] ?? 1
})
