// Isometric scenes: diamonds, blocks, order, shadows and fading.
import { type Block, encodeCells, type Layer, type Scene, type Tileset } from '@knockabout/model'
import { layer, lookOf, thing } from './art.ts'
import { type Drawing, room, solid } from './room.ts'
import {
  BACK,
  BLUE,
  bounds,
  count,
  GREEN,
  is,
  near,
  ok,
  play,
  RED,
  type Rgb,
  type Shot,
  shows,
  WHITE,
} from './shot.ts'

export const LEFT: Rgb = [200, 120, 0]
const RIGHT: Rgb = [120, 60, 0]
const paint = (rgb: Rgb) => `rgb(${rgb.join()})`
/** A diamond of floor (tile 1), and a cube 32 high (tile 2), both in cells of 64 x 64. */
const set: Drawing = [
  128,
  64,
  (pen) => {
    const shape = (colour: string, points: [number, number][]) => {
      pen.beginPath()
      for (const [x, y] of points) pen.lineTo(x, y)
      pen.fillStyle = colour
      pen.fill()
    }
    shape(paint(GREEN), [
      [32, 32],
      [64, 48],
      [32, 64],
      [0, 48],
    ])
    pen.translate(64, 0)
    shape(paint(LEFT), [
      [0, 16],
      [32, 32],
      [32, 64],
      [0, 48],
    ])
    shape(paint(RIGHT), [
      [64, 16],
      [32, 32],
      [32, 64],
      [64, 48],
    ])
    shape(paint(WHITE), [
      [32, 0],
      [64, 16],
      [32, 32],
      [0, 16],
    ])
  },
]
const VIEW: Scene['view'] = { kind: 'isometric', tile: { width: 32, height: 32 } }
export const ground = (
  blocks: Block[] = [],
  cell = 1,
  more: Partial<Layer> = {},
  others: Record<number, number> = {},
) =>
  layer('l_main', {
    tiles: {
      ...{
        tileset: 'u_yard',
        columns: 20,
        rows: 20,
        cells: encodeCells(Array.from({ length: 400 }, (_, i) => others[i] ?? cell)),
      },
      blocks: blocks.toSorted((a, b) => a[1] - b[1] || a[0] - b[0] || a[2] - b[2]),
    },
    ...more,
  })
const man = (more = {}) =>
  thing(
    't_man',
    [
      lookOf('k_man', 'a_man', 16, 28, 1, {
        ...{ anchor: { x: 8, y: 26 }, shape: { kind: 'box', x: -6, y: -6, w: 12, h: 12 }, solidHeight: 26 },
      }),
    ],
    more,
  )
const WALKS = { traits: [{ type: 'topDownMover' as const, on: true, settings: {} }] }
const YARD: Tileset = {
  ...{ id: 'u_yard', name: 'Yard', image: 'a_set', view: 'isometric', tileWidth: 64, tileHeight: 64 },
  ...{ margin: 0, spacing: 0 },
  tiles: [
    { shape: 'open', height: 0 },
    { shape: 'full', height: 32 },
  ],
}
/** The middle of the view is the point 320, 320, where cells 9 and 10 meet. */
export const yard = (
  layers: Layer[],
  copies: { id: string; x: number; y: number; height?: number }[] = [],
  scene: Partial<Scene> = {},
  manIs = {},
) =>
  room({
    pictures: { set, man: [16, 28, paint(RED)] },
    things: [man(manIs)],
    layers,
    copies,
    scene: { view: VIEW, width: 640, height: 640, cameraStart: { x: 320, y: 320 }, ...scene },
    doc: { tilesets: [YARD] },
  })
/** Where a point of the yard is on a canvas of the size of the view. */
export const at = (x: number, y: number, height = 0) =>
  [160 + (x - 320) - (y - 320), 90 + (x - 320 + (y - 320)) / 2 - height] as const
const reds = (shot: Shot) => count(shot, RED, 40)
/** The man with nothing near. */
const alone = async () => {
  const { doc, files } = await yard([ground()], [{ id: 'c_man', x: 320, y: 320 }], {}, WALKS)
  return (await play(doc, files)).draw()
}

export const isometric = {
  'a shot points along its way on slanted ground, wherever its picture looks': async () => {
    const drawn = async (width: number, height: number, faces?: number) => {
      const { doc, files } = await room({
        pictures: { bolt: solid(width, height, RED) },
        looks: {
          bolt: { anchor: { x: width / 2, y: height / 2 }, ...(faces === undefined ? {} : { faces }) },
        },
        copies: [{ id: 'c_bolt', x: 200, y: 200 }],
        scene: { view: VIEW },
      })
      for (const each of doc.things) each.traits = [{ type: 'projectile', on: true, settings: {} }]
      const game = await play(doc, files)
      const bolt = game.copy('c_bolt')
      const ways = [0, 45, 200].map((direction) => {
        Object.assign(bolt, { direction })
        return bounds(game.draw(), RED, 100)
      })
      game.end()
      return ways
    }
    const lying = await drawn(40, 8)
    ok('it is seen', lying.every(Boolean))
    ok('it turns', JSON.stringify(lying[0]) !== JSON.stringify(lying[1]))
    // Drawn standing, and looking down.
    const standing = await drawn(8, 40, 90)
    for (const [way, edges] of lying.entries())
      for (const [i, edge] of (edges ?? []).entries())
        near(`way ${way}, edge ${i}`, standing[way]?.[i] ?? -99, edge, 1)
  },
  'diamonds of floor cover the ground without a gap': async () => {
    const { doc, files } = await yard([ground()])
    for (const k of [1, 1.37, 2, 2.61]) {
      const game = await play(doc, files, { width: 320 * k, height: 180 * k })
      for (const [x, y] of [
        [0, 0],
        [13.3, 7.7],
      ] as const) {
        Object.assign(game.world, { camera: { x, y: 320 + y }, cameraSnap: true })
        const shot = game.draw()
        for (let b = 2; b < shot.height - 2; b++)
          for (let a = 2; a < shot.width - 2; a++) shows(shot, a, b, GREEN, `at ${k}`, 3)
      }
      game.end()
    }
  },
  'a cube painted into the ground hides whoever stands behind it, as a block does': async () => {
    const cubes = { [10 * 20 + 10]: 2, [11 * 20 + 10]: 2 }
    const copies = [{ id: 'c_man', x: 314, y: 336 }]
    // Nothing fades, so that the order alone decides.
    const painted = await yard([ground([], 1, {}, cubes)], copies, { fadeFor: [] }, WALKS)
    const placed = await yard(
      [ground([[10, 10, 0, 2], [10, 11, 0, 2]])], // biome-ignore format: a pair
      copies,
      { fadeFor: [] },
      WALKS,
    )
    const [game, other] = [await play(painted.doc, painted.files), await play(placed.doc, placed.files)]
    const whole = reds(await alone())
    const seen: number[] = []
    // Against the back of a cube on both sides, where the boxes touch, then in front of it on both sides.
    for (const [x, y] of [
      [314, 336],
      [314, 350],
      [336, 314],
      [358, 336],
      [336, 390],
    ] as const) {
      const shots = [game, other].map((each) => {
        Object.assign(each.copy('c_man'), { x, y, snap: true })
        return each.draw()
      }) as [Shot, Shot]
      seen.push(reds(shots[0]))
      near(`as with blocks at ${x}, ${y}`, reds(shots[0]), reds(shots[1]), 4)
    }
    const [a, b, c, d, e] = seen as [number, number, number, number, number]
    ok(
      `hidden in part at the back: ${seen} of ${whole}`,
      [a, b, c].every((n) => n > 0 && n < whole * 0.8),
    )
    ok(`whole in front: ${seen} of ${whole}`, d > whole - 6 && e > whole - 6)
  },
  'a cube stands in its cell, on its base, and stacks': async () => {
    const { doc, files } = await yard([ground([[10, 10, 0, 2]])])
    const game = await play(doc, files)
    const shot = game.draw()
    // The cell reaches from 320 to 352 on both sides.
    shows(shot, ...at(336, 336, 32), WHITE, 'the middle of its top')
    shows(shot, at(336, 352)[0], at(336, 352, 16)[1], LEFT, 'the left side')
    shows(shot, at(352, 336)[0], at(352, 336, 16)[1], RIGHT, 'the right side')
    const sides = bounds(shot, LEFT, 60) as [number, number, number, number]
    is('its sides', [sides[0], sides[2]], [128, 160])
    near('and their top', sides[1], 74, 1)
    game.end()
    const two = await yard([
      ground([
        [10, 10, 0, 2],
        [10, 10, 32, 2],
      ]),
    ])
    const stack = (await play(two.doc, two.files)).draw()
    shows(stack, ...at(336, 336, 64), WHITE, 'the upper top')
    ok('the lower top is covered', count(stack, WHITE, 10) < count(shot, WHITE, 10) * 1.05)
  },
  'a Copy goes behind a block and in front of it': async () => {
    const { doc, files } = await yard(
      [ground([[10, 10, 0, 2]])],
      [
        { id: 'c_man_1', x: 312, y: 340 },
        { id: 'c_man_2', x: 360, y: 340 },
      ],
    )
    const game = await play(doc, files)
    const [behind, front] = [game.copy('c_man_1'), game.copy('c_man_2')]
    const alone = 16 * 28
    front.visible = false
    const hidden = reds(game.draw())
    ok(`partly hidden: ${hidden}`, hidden > 20 && hidden < alone * 0.8)
    front.visible = true
    behind.visible = false
    is('whole in front', reds(game.draw()), alone)
    front.x = 336
    front.y = 336
    front.height = 32
    is('whole on top', reds(game.draw()), alone)
    front.height = 0
    front.x = 305
    front.y = 320
    ok('behind again', reds(game.draw()) < alone)
  },
  'a shadow lies on the ground, or on the block below, and shrinks with height': async () => {
    const { doc, files } = await yard([ground([[12, 8, 0, 2]])], [{ id: 'c_man', x: 320, y: 320 }], {}, WALKS)
    const game = await play(doc, files)
    const copy = game.copy('c_man')
    // The shadow is the only thing that darkens green or white.
    const shade = (x: number, y: number, height: number) => {
      const [a, b] = at(x, y, height)
      return game.draw().at(a, b)[1]
    }
    copy.height = 40
    near('35% going to 15% at 160', shade(320, 320, 0), 200 * (1 - (0.35 - 0.2 * 0.25)), 4)
    copy.height = 160
    near('faint', shade(320, 320, 0), 200 * 0.85, 4)
    const wide = () => {
      const shot = game.draw()
      let n = 0
      for (let x = 100; x < 220; x++) if (shot.at(x, 90)[1] < 190) n++
      return n
    }
    const small = wide()
    copy.height = 30
    ok(`smaller: ${small} and ${wide()}`, small < wide() * 0.75 && small > 3)
    Object.assign(copy, { x: 12 * 32 + 16, y: 8 * 32 + 16, height: 72 })
    near('on the block', shade(12 * 32 + 16, 8 * 32 + 16, 32), 255 * (1 - 0.3), 6)
  },
  'a shadow lies on a full cell of the ground too, and shows there': async () => {
    // The same cube, once as a cell of the ground and once as a block.
    const cell = 8 * 20 + 12
    const shown: number[] = []
    for (const layers of [ground([], 1, {}, { [cell]: 2 }), ground([[12, 8, 0, 2]])]) {
      const made = await yard(
        [layers],
        [{ id: 'c_man', x: 12 * 32 + 16, y: 8 * 32 + 16, height: 72 }],
        {},
        WALKS,
      )
      const shot = (await play(made.doc, made.files)).draw()
      shown.push(shot.at(...at(12 * 32 + 16, 8 * 32 + 16, 32))[1])
    }
    is('the same on both', shown[0], shown[1])
    near('and dark', shown[0] as number, 255 * (1 - 0.3), 6)
  },
  'each block of a stack shows its own tile': async () => {
    const made = await yard([
      ground([
        [10, 10, 0, 2],
        [10, 10, 32, 1],
      ]),
    ])
    const shot = (await play(made.doc, made.files)).draw()
    shows(shot, ...at(336, 336, 32), GREEN, 'the diamond on top')
    shows(shot, at(336, 352)[0], at(336, 352, 16)[1], LEFT, 'the cube below')
    is('no white is left', count(shot, WHITE, 10), 0)
  },
  'a Solid Copy that hides the chosen fades, unless its Thing never does': async () => {
    const level = async (more: object) => {
      const wall = thing(
        't_wall',
        [
          lookOf('k_wall', 'a_wall', 64, 96, 1, {
            ...{
              anchor: { x: 32, y: 80 },
              shape: { kind: 'box', x: -16, y: -16, w: 32, h: 32 },
              solidHeight: 64,
            },
          }),
        ],
        more,
      )
      const made = await room({
        pictures: { set, man: [16, 28, paint(RED)], wall: [64, 96, paint(BLUE)] },
        things: [man(), wall],
        layers: [layer('l_main')],
        copies: [
          { id: 'c_man', x: 320, y: 320 },
          { id: 'c_wall', x: 345, y: 345 },
        ],
        scene: { view: VIEW, width: 640, height: 640, cameraStart: { x: 320, y: 320 }, fadeFor: ['t_man'] },
      })
      const game = await play(made.doc, made.files)
      for (let i = 0; i < 12; i++) game.step()
      // Beside the man, where only the wall is.
      const [x, y] = at(345, 345)
      return (game.draw(1).at(x + 25, y)[2] - BACK[2]) / (BLUE[2] - BACK[2])
    }
    const solid = { traits: [{ type: 'solid' as const, on: true, settings: {} }] }
    near('a Solid', await level(solid), 0.35, 0.02)
    near('one that never fades', await level({ ...solid, neverFades: true }), 1, 0.01)
    near('one that is not Solid', await level({}), 1, 0.01)
  },
  'a shadow lies whole over floor made of Copies, and under its own Copy': async () => {
    const { doc, files } = await room({
      pictures: { set, man: [16, 28, paint(RED)] },
      things: [
        man(WALKS),
        thing('t_floor', [
          lookOf('k_floor', 'a_set', 64, 32, 1, {
            facings: [{ frames: [{ image: 'a_set', x: 0, y: 32, w: 64, h: 32 }] }],
            shape: { kind: 'box', x: -16, y: -16, w: 32, h: 32 },
          }),
        ]),
      ],
      layers: [layer('l_main')],
      copies: [
        ...Array.from({ length: 400 }, (_, i) => ({
          ...{ id: `c_floor_${i}`, x: (i % 20) * 32 + 16, y: Math.floor(i / 20) * 32 + 16 },
        })),
        { id: 'c_man', x: 320, y: 320, height: 60 },
      ],
      scene: { view: VIEW, width: 640, height: 640, cameraStart: { x: 320, y: 320 } },
    })
    const game = await play(doc, files)
    const shot = game.draw()
    for (const [x, y] of [
      [-3, 0],
      [3, 0],
      [0, -1],
      [0, 1],
    ] as const)
      ok(`dark at ${x}, ${y}`, shot.at(160 + x, 90 + y)[1] < 165)
    game.copy('c_man').height = 0
    is('the Copy is whole', reds(game.draw()), 16 * 28)
  },
  'stepped snow on a layer that lies on the ground is under shadows, crates and people': async () => {
    // A square of snow: white on top, with a blue edge as high as it rises.
    const snow = (rise: number): Drawing => [
      64,
      32 + rise,
      (pen) => {
        for (const [colour, down] of [
          [BLUE, rise],
          [WHITE, 0],
        ] as const) {
          pen.beginPath()
          for (const [x, y] of [
            [32, 0],
            [64, 16],
            [32, 32],
            [0, 16],
          ] as const)
            pen.lineTo(x, y + down)
          pen.fillStyle = paint(colour)
          pen.fill()
        }
      },
    ]
    const drawnWith = async (liesOnGround: boolean, height: number) => {
      const square = (id: string, image: string, rise: number) =>
        thing(id, [
          lookOf(`k_${image}`, `a_${image}`, 64, 32 + rise, 1, {
            ...{ anchor: { x: 32, y: 16 + rise }, shape: { kind: 'box', x: -16, y: -16, w: 32, h: 32 } },
          }),
        ])
      const cells = Array.from({ length: 36 }, (_, i) => ({
        column: 7 + (i % 6),
        row: 7 + Math.floor(i / 6),
      }))
      const made = await room({
        pictures: { set, man: [16, 28, paint(RED)], deep: snow(11), low: snow(8.5) },
        things: [man(WALKS), square('t_deep', 'deep', 11), square('t_low', 'low', 8.5)],
        layers: [
          ground([[8, 10, 0, 2]]),
          layer('l_snow', liesOnGround ? { liesOnGround } : {}),
          layer('l_people'),
        ],
        copies: [
          // Higher at the back, and lower from the middle on.
          ...cells.map(({ column, row }) => ({
            ...{
              id: `c_snow_${column}_${row}`,
              thing: column + row < 19 ? 't_deep' : 't_low',
              layer: 'l_snow',
            },
            ...{ x: column * 32 + 16, y: row * 32 + 16 },
          })),
          { id: 'c_man', layer: 'l_people', x: 320, y: 320, height },
        ],
        scene: { view: VIEW, width: 640, height: 640, cameraStart: { x: 320, y: 320 } },
        doc: { tilesets: [YARD] },
      })
      return (await play(made.doc, made.files)).draw()
    }
    // The shadow falls where four squares meet. Dark wherever it is not covered.
    const dark = (shot: Shot) => {
      let n = 0
      for (let x = -4; x < 4; x++) for (let y = -2; y < 2; y++) if (shot.at(160 + x, 90 + y)[2] < 215) n++
      return n
    }
    is('the whole shadow shows', dark(await drawnWith(true, 60)), 32)
    ok('which it does not without the setting', dark(await drawnWith(false, 60)) < 28)
    const shot = await drawnWith(true, 0)
    is('the man is whole', reds(shot), 16 * 28)
    // The crate stands in column 8, row 10. Snow in front of it must not cut its sides.
    shows(shot, at(272, 352)[0], at(272, 352, 4)[1], LEFT, 'the left side of the crate, near its foot')
    shows(shot, at(288, 336)[0], at(288, 336, 4)[1], RIGHT, 'the right side')
  },
  'without a mover, on the ground, there is no shadow': async () => {
    const { doc, files } = await yard([ground()], [{ id: 'c_man', x: 320, y: 320 }])
    const shot = (await play(doc, files)).draw()
    is('only green and red', count(shot, GREEN, 9) + count(shot, RED, 9), 320 * 180)
    const dark = async (manIs: object, height = 0) => {
      const made = await yard([ground()], [{ id: 'c_man', x: 320, y: 320, height }], {}, manIs)
      const game = await play(made.doc, made.files)
      return count(game.draw(), [0, 130, 0], 30)
    }
    ok('unless its Thing asks for one', (await dark({ shadow: true })) > 5)
    is('and a mover may do without', await dark({ ...WALKS, shadow: false }, 60), 0)
  },
  'scenery that hides the chosen fades to 35% in 0.15 s, and comes back': async () => {
    const { doc, files } = await yard(
      [
        ground([
          [10, 10, 0, 2],
          [10, 10, 32, 2],
          [13, 8, 0, 2],
        ]),
      ],
      [{ id: 'c_man', x: 311, y: 311 }],
      { fadeFor: ['t_man'] },
    )
    const game = await play(doc, files)
    const [x, y] = at(336, 352, 8)
    const level = () => (game.draw(1).at(x + 6, y)[0] - GREEN[0]) / LEFT[0]
    for (let i = 0; i < 4; i++) game.step()
    const early = level()
    ok(`on its way: ${early}`, early > 0.4 && early < 0.95)
    for (let i = 0; i < 6; i++) game.step()
    near('faded', level(), 0.35, 0.03)
    const [ox, oy] = at(13 * 32 + 16, 9 * 32, 16)
    is('the others stay', game.draw(1).at(ox - 6, oy), LEFT)
    Object.assign(game.copy('c_man'), { x: 400, y: 400 })
    game.step()
    ok('not back at once', level() < 0.6)
    for (let i = 0; i < 12; i++) game.step()
    near('back', level(), 1, 0.01)
    const off = await play({ ...doc, scenes: doc.scenes.map((s) => ({ ...s, fadeFor: [] })) }, files)
    for (let i = 0; i < 12; i++) off.step()
    is('off with an empty list', off.draw(1).at(x + 6, y), LEFT)
  },
  'the floor of a layer is behind the Copies of every ground layer, and fixed layers are in front':
    async () => {
      const { doc, files } = await room({
        pictures: { set, man: [16, 28, paint(RED)], blue: [30, 30, paint(BLUE)] },
        things: [man()],
        layers: [layer('l_low'), ground([], 1), layer('l_hud', { fixed: true })],
        copies: [
          { id: 'c_man', layer: 'l_low', x: 320, y: 320 },
          { id: 'c_blue', layer: 'l_hud', x: 145, y: 60 },
        ],
        scene: { view: VIEW, width: 640, height: 640, cameraStart: { x: 320, y: 320 } },
        doc: {
          tilesets: [
            {
              ...{
                id: 'u_yard',
                name: 'Yard',
                image: 'a_set',
                view: 'isometric',
                tileWidth: 64,
                tileHeight: 64,
              },
              ...{ margin: 0, spacing: 0, tiles: [{ shape: 'open', height: 0 }] },
            },
          ],
        },
      })
      const shot = (await play(doc, files)).draw()
      is('the panel', bounds(shot, BLUE), [145, 60, 175, 90])
      shows(shot, 160, 91, RED, 'the man over the floor')
      is('no background', count(shot, BACK, 0), 0)
    },
}
