// Copies, layers, text and the camera.
import type { Asset, CopyPlacement, Thing } from '@knockabout/model'
import { layer, lookOf, thing } from './art.ts'
import { blockFont } from './font.ts'
import { fourTiles, mapOf, setOf } from './pictures.ts'
import { type Drawing, room, solid } from './room.ts'
import {
  BACK,
  BLACK,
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
  read,
  type Shot,
  shows,
  WHITE,
} from './shot.ts'

/** Left half red, right half green; the lower half of each darker. */
const quarters: Drawing = [
  40,
  40,
  (pen) => {
    pen.fillStyle = 'rgb(255, 0, 0)'
    pen.fillRect(0, 0, 20, 40)
    pen.fillStyle = 'rgb(0, 200, 0)'
    pen.fillRect(20, 0, 20, 40)
    pen.fillStyle = 'rgb(0, 0, 255)'
    pen.fillRect(0, 20, 20, 20)
    pen.fillStyle = 'rgb(255, 255, 255)'
    pen.fillRect(20, 20, 20, 20)
  },
]
const four = (shot: Shot, x: number, y: number, colours: [Rgb, Rgb, Rgb, Rgb], what: string) => {
  const [a, b, c, d] = colours
  shows(shot, x - 10, y - 10, a, `${what}: top left`)
  shows(shot, x + 10, y - 10, b, `${what}: top right`)
  shows(shot, x - 10, y + 10, c, `${what}: bottom left`)
  shows(shot, x + 10, y + 10, d, `${what}: bottom right`)
}
const MIDDLE = { anchor: { x: 20, y: 20 } }
const words = (more: Partial<NonNullable<Thing['text']>> = {}) =>
  thing('t_words', [], {
    kind: 'text',
    text: { content: 'HHHH', size: 20, colour: '#ffffff', align: 'left', width: 100, height: 30, ...more },
  })
const oneRed = (copy: Partial<CopyPlacement> = {}, more = {}) =>
  room({
    pictures: { red: solid(20, 20, RED) },
    copies: [{ id: 'c_red', x: 100, y: 60, ...copy }],
    ...more,
  })

export const copies = {
  'turning goes clockwise about the anchor, and flips keep it in place': async () => {
    const { doc, files } = await room({
      pictures: { quarters },
      looks: { quarters: MIDDLE },
      copies: [
        { id: 'c_quarters_1', x: 40, y: 40 },
        { id: 'c_quarters_2', x: 100, y: 40, angle: 90 },
        { id: 'c_quarters_3', x: 160, y: 40, flipX: true },
        { id: 'c_quarters_4', x: 220, y: 40, flipY: true },
        { id: 'c_quarters_5', x: 280, y: 40, angle: 90, flipX: true },
      ],
    })
    const shot = (await play(doc, files)).draw()
    four(shot, 40, 40, [RED, GREEN, BLUE, WHITE], 'plain')
    four(shot, 100, 40, [BLUE, RED, WHITE, GREEN], 'turned')
    four(shot, 160, 40, [GREEN, RED, WHITE, BLUE], 'flipped across')
    four(shot, 220, 40, [BLUE, WHITE, RED, GREEN], 'flipped down')
    four(shot, 280, 40, [WHITE, GREEN, BLUE, RED], 'flipped, then turned')
  },
  'size and opacity are percent, and a hidden one is not drawn': async () => {
    const { doc, files } = await room({
      pictures: { red: solid(20, 20, RED) },
      copies: [
        { id: 'c_red_1', x: 20, y: 20, size: 150 },
        { id: 'c_red_2', x: 100, y: 20, opacity: 50 },
        { id: 'c_red_3', x: 160, y: 20, visible: false },
        { id: 'c_red_4', x: 220, y: 20, size: 0 },
      ],
    })
    const shot = (await play(doc, files)).draw()
    is('larger', bounds(shot, RED), [20, 20, 50, 50])
    shows(shot, 110, 30, [144, 32, 48], 'half')
    shows(shot, 170, 30, BACK, 'hidden')
    shows(shot, 221, 21, BACK, 'no size')
  },
  'a step is drawn part of the way from the one before': async () => {
    const { doc, files } = await oneRed()
    const game = await play(doc, files)
    game.step()
    const red = game.copy('c_red')
    Object.assign(red.before, { x: 100, y: 60 })
    Object.assign(red, { x: 120, y: 80, snap: false })
    is('at the start', bounds(game.draw(0), RED), [100, 60, 120, 80])
    is('a quarter', bounds(game.draw(0.25), RED, 100), [105, 65, 125, 85])
    is('half', bounds(game.draw(0.5), RED), [110, 70, 130, 90])
    is('at the end', bounds(game.draw(1), RED), [120, 80, 140, 100])
    red.snap = true
    is('not after a jump', bounds(game.draw(0.5), RED), [120, 80, 140, 100])
  },
  'size, opacity and fill are blended too, and an angle goes the short way round': async () => {
    const { doc, files } = await room({
      pictures: { quarters },
      looks: { quarters: MIDDLE },
      copies: [{ id: 'c_quarters', x: 100, y: 90 }],
    })
    const game = await play(doc, files)
    game.step()
    const copy = game.copy('c_quarters')
    Object.assign(copy.before, { angle: 350 })
    Object.assign(copy, { angle: 10, snap: false })
    four(game.draw(0.5), 100, 90, [RED, GREEN, BLUE, WHITE], 'halfway between 350 and 10')
    copy.before.angle = 10
    copy.angle = 350
    four(game.draw(0.5), 100, 90, [RED, GREEN, BLUE, WHITE], 'and back again')
    Object.assign(copy.before, { angle: 0, size: 100, opacity: 100 })
    Object.assign(copy, { angle: 0, size: 200, opacity: 0 })
    const shot = game.draw(0.5)
    shows(shot, 100 + 28, 90 + 28, [144, 160, 176], 'half as strong, half larger')
    shows(shot, 100 + 32, 90 + 32, BACK, 'not larger still')
  },
  'the camera is blended unless it has jumped, and only moving layers follow it': async () => {
    const { doc, files } = await room({
      pictures: {
        red: solid(20, 20, RED),
        green: solid(20, 20, GREEN),
        blue: solid(20, 20, BLUE),
        white: solid(20, 20, WHITE),
      },
      layers: [
        layer('l_far', { parallax: { x: 0.5, y: 0.25 } }),
        layer('l_main'),
        layer('l_near', { parallax: { x: 2, y: 1 } }),
        layer('l_hud', { fixed: true }),
      ],
      copies: [
        { id: 'c_green', layer: 'l_far', x: 100, y: 60 },
        { id: 'c_red', layer: 'l_main', x: 150, y: 60 },
        { id: 'c_blue', layer: 'l_near', x: 280, y: 100 },
        { id: 'c_white', layer: 'l_hud', x: 10, y: 10 },
      ],
    })
    const game = await play(doc, files)
    Object.assign(game.world, {
      cameraBefore: { x: 160, y: 90 },
      camera: { x: 200, y: 130 },
      cameraSnap: false,
    })
    const all = (shot: Shot) => [RED, GREEN, BLUE, WHITE].map((colour) => bounds(shot, colour)?.slice(0, 2))
    is('at the end', all(game.draw(1)), [
      [110, 20],
      [80, 50],
      [200, 60],
      [10, 10],
    ])
    is('halfway', all(game.draw(0.5)), [
      [130, 40],
      [90, 55],
      [240, 80],
      [10, 10],
    ])
    game.world.cameraSnap = true
    is('after a jump', all(game.draw(0.5)), all(game.draw(1)))
  },
  'a zoom draws the scene larger about the middle, backdrops less, and fixed layers never': async () => {
    const { doc, files } = await room({
      pictures: { red: solid(20, 20, RED), green: solid(20, 20, GREEN), white: solid(20, 20, WHITE) },
      layers: [
        layer('l_far', { parallax: { x: 0.5, y: 0.5 } }),
        layer('l_main'),
        layer('l_hud', { fixed: true }),
      ],
      copies: [
        { id: 'c_red', layer: 'l_far', x: 60, y: 45 },
        { id: 'c_green', layer: 'l_main', x: 170, y: 100 },
        { id: 'c_white', layer: 'l_hud', x: 10, y: 10 },
      ],
    })
    for (const picture of ['smooth', 'pixel'] as const)
      for (const k of [1, 1.5]) {
        const game = await play({ ...doc, picture }, files, { width: 320 * k, height: 180 * k })
        const all = () => {
          const shot = game.draw()
          return [RED, GREEN, WHITE].map((colour) => bounds(shot, colour)?.map((n) => Math.round(n / k)))
        }
        const set = (zoom: number) =>
          Object.assign(game.world, { camera: { x: 160, y: 90, zoom }, cameraSnap: true })
        const hud = [10, 10, 30, 30]
        set(200)
        // From the middle, 160, 90: the red one is 100 left and 45 up, times 1.5. The green one 10 and 10, times 2.
        const [far, ...rest] = all()
        is(`${picture} at 200`, rest, [[180, 110, 220, 150], hud])
        ok(
          `${picture} far: ${far}`,
          [10, 23, 40, 53].every((n, i) => Math.abs((far?.[i] ?? 0) - n) <= 1),
        )
        set(50)
        is(`${picture} at 50`, all().slice(1), [[165, 95, 175, 105], hud])
        set(300)
        is(`${picture} at 300`, all().slice(1), [[190, 120, 250, 180], hud])
        game.end()
      }
  },
  'no gap opens between tiles at any zoom, and the far edge of the view is filled': async () => {
    for (const picture of ['smooth', 'pixel'] as const) {
      const { doc, files } = await room({
        pictures: { set: fourTiles(16) },
        layers: [mapOf(() => 1, 200, 120)],
        scene: { view: { kind: 'flat', tile: { width: 16, height: 16 } }, width: 3200, height: 1920 },
        doc: { picture, tilesets: [setOf()] },
      })
      for (const k of [1, 1.37]) {
        const game = await play(doc, files, { width: 320 * k, height: 180 * k })
        // At 100, all but a row of bar at most, where the canvas is not quite the shape of the view.
        const plain = game.draw()
        const whole = count(plain, RED, 3)
        ok(`${picture} ${k}: ${whole}`, whole >= plain.width * (plain.height - 1))
        for (const zoom of [25, 41, 87.3, 113, 150, 200, 263.7, 400]) {
          Object.assign(game.world, { camera: { x: 1500.3, y: 900.7, zoom }, cameraSnap: true })
          const shot = game.draw()
          is(`${picture} ${k} at ${zoom}`, count(shot, RED, 3), whole)
        }
        game.end()
      }
    }
  },
  'things that come into view while zooming out are there at once, and less motion jumps': async () => {
    const { doc, files } = await room({
      pictures: { red: solid(20, 20, RED) },
      copies: [{ id: 'c_red', x: 700, y: 80 }],
    })
    const game = await play(doc, files)
    const glide = { from: 100, to: 25, step: 1, steps: 9 }
    Object.assign(game.world, {
      ...{ cameraBefore: { x: 160, y: 90 }, camera: { x: 160, y: 90, zoom: 60, glide }, cameraSnap: false },
    })
    is('not yet in sight', bounds(game.draw(0), RED), null)
    game.prefer('on')
    // 540 to the right, a quarter as far: 135.
    is('at the end at once', bounds(game.draw(0), RED)?.slice(0, 2), [295, 88])
    game.prefer('off')
    is('and back', bounds(game.draw(0), RED), null)
  },
  'later layers cover earlier ones, and z orders one layer': async () => {
    const at = { x: 50, y: 50 }
    const { doc, files } = await room({
      pictures: { red: solid(30, 30, RED), green: solid(20, 20, GREEN), blue: solid(10, 10, BLUE) },
      layers: [layer('l_one'), layer('l_two', { opacity: 50 }), layer('l_off', { visible: false })],
      copies: [
        { id: 'c_blue_1', layer: 'l_one', ...at, z: 2 },
        { id: 'c_green_1', layer: 'l_one', ...at, z: 1 },
        { id: 'c_red_1', layer: 'l_one', ...at },
        { id: 'c_red_2', layer: 'l_one', x: 150, y: 50 },
        { id: 'c_blue_2', layer: 'l_one', x: 150, y: 50 },
        { id: 'c_green_2', layer: 'l_two', x: 220, y: 50 },
        { id: 'c_green_3', layer: 'l_off', x: 280, y: 50 },
      ],
    })
    const shot = (await play(doc, files)).draw()
    shows(shot, 55, 55, BLUE, 'highest z')
    shows(shot, 65, 65, GREEN, 'middle z')
    shows(shot, 75, 75, RED, 'lowest z')
    shows(shot, 155, 55, BLUE, 'with equal z, the later')
    shows(shot, 225, 55, [16, 132, 48], 'a layer at half strength')
    shows(shot, 285, 55, BACK, 'a hidden layer')
  },
  'tiles take the opacity and the pull of their layer, and lie behind its Copies': async () => {
    const { doc, files } = await room({
      pictures: { set: fourTiles(16), green: solid(8, 8, GREEN) },
      layers: [
        mapOf((i) => (i === 0 ? 1 : 0), 60, 40, { opacity: 50, parallax: { x: 0.5, y: 0.5 } }),
        layer('l_top'),
      ],
      copies: [
        { id: 'c_green', layer: 'l_top', x: 0, y: 0 },
        { id: 'c_green_2', x: 8, y: 0 },
      ],
      scene: { view: { kind: 'flat', tile: { width: 16, height: 16 } } },
      doc: { tilesets: [setOf()] },
    })
    const game = await play(doc, files)
    const shot = game.draw()
    shows(shot, 12, 12, [144, 32, 48], 'half')
    shows(shot, 4, 4, GREEN, 'the Copy of the next layer')
    shows(shot, 12, 4, [72, 116, 24], 'the Copy of the same layer, over the tile')
    Object.assign(game.world, { camera: { x: 140, y: 70 }, cameraSnap: true })
    shows(game.draw(), 14, 14, [144, 32, 48], 'moved by half')
    shows(game.draw(), 8, 8, BACK, 'and gone from there')
  },
  'fill grows from the side the Look names, and turns with the picture': async () => {
    const sides = ['bottom', 'top', 'left', 'right'] as const
    const { doc, files } = await room({
      pictures: { red: solid(40, 40, RED) },
      things: sides.map((side) =>
        thing(`t_${side}`, [
          lookOf(`k_${side}`, 'a_red', 40, 40, 1, {
            anchor: { x: 0, y: 0 },
            ...(side === 'bottom' ? {} : { fillFrom: side }),
          }),
        ]),
      ),
      copies: [
        ...sides.map((side, i) => ({ id: `c_${side}`, x: 10 + i * 60, y: 10, fill: 25 })),
        { id: 'c_left_2', x: 60, y: 80, fill: 25, flipX: true },
        { id: 'c_left_3', x: 120, y: 80, fill: 25, angle: 90 },
        { id: 'c_left_4', x: 150, y: 80, fill: 0 },
        { id: 'c_left_5', x: 200, y: 80, fill: 0.1 },
        { id: 'c_left_6', x: 250, y: 80, fill: 99.9 },
      ],
    })
    for (const k of [1, 2]) {
      const game = await play(doc, files, { width: 320 * k, height: 180 * k })
      const shot = game.draw()
      const part = (x: number, y: number, w = 58, h = 60) => {
        const cut: Shot = {
          ...shot,
          width: w * k,
          height: h * k,
          at: (a, b) => shot.at(x * k + a, y * k + b),
        }
        const box = bounds(cut, RED, 100)
        return box && [box[0] / k + x, box[1] / k + y, box[2] / k + x, box[3] / k + y]
      }
      is('from the bottom', part(5, 5), [10, 40, 50, 50])
      is('from the top', part(65, 5), [70, 10, 110, 20])
      is('from the left', part(125, 5), [130, 10, 140, 50])
      is('from the right', part(185, 5), [220, 10, 230, 50])
      is('flipped', part(0, 70, 62), [50, 80, 60, 120])
      is('turned', part(75, 70), [80, 80, 120, 90])
      is('nothing', part(145, 70, 45), null)
      const least = part(195, 70, 45) as [number, number, number, number]
      ok(`hardly anything still shows: ${least}`, least[0] === 200 && least[2] > 200 && least[2] <= 201)
      const most = part(245, 70, 45) as [number, number, number, number]
      ok(`nearly all leaves a gap: ${most}`, most[0] === 250 && most[2] >= 289 && most[2] < 290)
      game.end()
    }
  },
  'frames follow the clock of the Look, and its ways of repeating': async () => {
    const strip: Drawing = fourTiles(16)
    const colours = [RED, GREEN, WHITE]
    const frames = [0, 1, 2].map((i) => ({
      ...{ image: 'a_strip', x: i * 16, y: 0, w: 16, h: 16 },
      ...(i === 1 ? { hold: 2 } : {}),
    }))
    const ways = ['loop', 'once', 'backAndForth'] as const
    const { doc, files } = await room({
      pictures: { strip },
      things: ways.map((repeats) =>
        thing(`t_${repeats}`, [
          lookOf(`k_${repeats}`, 'a_strip', 16, 16, 1, { repeats, facings: [{ frames }], fps: 10 }),
        ]),
      ),
      copies: ways.map((way, i) => ({ id: `c_${way}`, x: 20 + i * 40, y: 20 })),
    })
    const game = await play(doc, files)
    const seen: Record<string, number[]> = { loop: [], once: [], backAndForth: [] }
    for (let beat = 0; beat < 8; beat++) {
      for (const way of ways) game.copy(`c_${way}`).lookStep = beat * 6 + 5
      const shot = game.draw()
      ways.forEach((way, i) => {
        const [r, g, b] = shot.at(20 + i * 40, 20)
        seen[way]?.push(colours.findIndex((c) => c[0] === r && c[1] === g && c[2] === b))
      })
    }
    is('loop', seen.loop, [0, 1, 1, 2, 0, 1, 1, 2])
    is('once', seen.once, [0, 1, 1, 2, 2, 2, 2, 2])
    is('back and forth', seen.backAndForth, [0, 1, 1, 2, 1, 1, 0, 1])
  },
  'a Copy shows its facing, mirrored where the Look says so, and the nearest if one is not drawn':
    async () => {
      const half = (colour: string): Drawing => [
        20,
        20,
        (pen) => {
          pen.fillStyle = colour
          pen.fillRect(0, 0, 10, 20)
        },
      ]
      const frame = (image: string) => ({ frames: [{ image, x: 0, y: 0, w: 20, h: 20 }] })
      const { doc, files } = await room({
        pictures: { right: half('#ff0000'), down: half('#00c800') },
        things: [
          thing('t_man', [
            lookOf('k_man', 'a_right', 20, 20, 1, {
              facings: [frame('a_right'), frame('a_down'), { mirrorOf: 0 }, null],
            }),
          ]),
        ],
        copies: [0, 90, 180, 270].map((_, i) => ({ id: `c_man_${i}`, x: 30 + i * 60, y: 30 })),
      })
      const game = await play(doc, files)
      ;[0, 90, 180, 270].forEach((facing, i) => {
        game.copy(`c_man_${i}`).facing = facing
      })
      const shot = game.draw()
      const sides = (i: number): [Rgb, Rgb] => [shot.at(25 + i * 60, 30), shot.at(35 + i * 60, 30)]
      is('right', sides(0), [RED, BACK])
      is('down', sides(1), [GREEN, BACK])
      is('left is right, mirrored', sides(2), [BACK, RED])
      is('up is not drawn: clockwise first gives right', sides(3), [RED, BACK])
    },
  'text lies in its box, to the left, in the middle or to the right': async () => {
    const boxes: ([number, number, number, number] | null)[] = []
    for (const align of ['left', 'centre', 'right'] as const) {
      const { doc, files } = await room({
        things: [words({ align })],
        copies: [{ id: 'c_words', x: 160, y: 90 }],
        doc: { picture: 'smooth' },
      })
      const game = await play(doc, files)
      boxes.push(bounds(game.draw(), WHITE, 120))
      game.end()
    }
    const [left, centre, right] = boxes as [number, number, number, number][] as [
      [number, number, number, number],
      [number, number, number, number],
      [number, number, number, number],
    ]
    // The box is 100 wide with the anchor in its middle.
    near('left edge', left[0], 111, 2)
    near('right edge', right[2], 209, 2)
    near('middle', (centre[0] + centre[2]) / 2, 160, 1.5)
    for (const box of [left, centre, right]) near('halfway down', (box[1] + box[3]) / 2, 90, 2)
  },
  'text is as sharp as the canvas, also when enlarged, and breaks into lines': async () => {
    const { doc, files } = await room({
      things: [words({ content: 'HHHH HHHH HHHH', height: 90 })],
      copies: [{ id: 'c_words', x: 160, y: 90 }],
    })
    const soft = async (k: number, size: number) => {
      const game = await play(
        { ...doc, scenes: doc.scenes.map((s) => ({ ...s, copies: s.copies.map((c) => ({ ...c, size })) })) },
        files,
        { width: 320 * k, height: 180 * k },
      )
      const shot = game.draw()
      let [full, part] = [0, 0]
      for (let y = 0; y < shot.height; y++)
        for (let x = 0; x < shot.width; x++) {
          const [r] = shot.at(x, y)
          if (r > 245) full++
          else if (r > 45) part++
        }
      const box = bounds(shot, WHITE, 120) as [number, number, number, number]
      game.end()
      return { share: part / (full + part), height: (box[3] - box[1]) / k }
    }
    const [one, four, enlarged] = [await soft(1, 100), await soft(4, 100), await soft(1, 300)]
    ok(`three lines: ${one.height}`, one.height > 55 && one.height < 75)
    ok(`soft at 4: ${four.share}`, four.share < 0.25 && four.share < one.share * 0.6)
    ok(`soft when enlarged: ${enlarged.share}`, enlarged.share < one.share * 0.8)
  },
  'text in a pixel project is made of whole pixels': async () => {
    const { doc, files } = await room({
      things: [words()],
      copies: [{ id: 'c_words', x: 160.3, y: 90 }],
      doc: { picture: 'pixel' },
    })
    const shot = (await play(doc, files, { width: 640, height: 360 })).draw()
    ok('there are words', count(shot, WHITE, 0) > 400)
    is('nothing between', count(shot, WHITE, 0) + count(shot, BACK, 0), 640 * 360)
    for (let y = 0; y < 360; y += 2)
      for (let x = 0; x < 640; x += 2) is(`${x}, ${y}`, shot.at(x, y), shot.at(x + 1, y + 1))
  },
  'a key in words is drawn as a cap, as wide as it is measured, and a pad button as four with one full':
    async () => {
      const { doc, files } = await room({
        things: [words({ content: 'HH' })],
        copies: [{ id: 'c_words', x: 160, y: 90 }],
        doc: {
          controls: [
            { id: 'i_go', name: 'Go', player: 1, role: 'action1', keys: ['KeyH'], gamepad: ['south'] },
          ],
        },
      })
      const game = await play(doc, files)
      const show = (text: string, more: object = {}) => {
        game.copy('c_words').shownText = text
        game.picture.draw(game.world, 1, { highlight: false, ...more })
        return read(game.canvas)
      }
      const at = (shot: Shot) => bounds(shot, WHITE, 60) ?? [0, 0, 0, 0]
      const plain = at(show('H'))
      const named = at(show('{i_go}'))
      is('without a cap it is the letter', named, plain)
      const cap = at(show('{key:i_go}'))
      ok('a cap is taller than the letter', cap[3] - cap[1] > plain[3] - plain[1] + 4)
      ok('and wider', cap[2] - cap[0] > plain[2] - plain[0] + 4)
      const both = at(show('H{key:i_go}H'))
      ok(
        'letters stand clear on both sides of it',
        both[2] - both[0] > cap[2] - cap[0] + 2 * (plain[2] - plain[0]),
      )
      is('what names nothing stays', at(show('{key:x}'))[2] > plain[2], true)
      // The lowest of four places is full, so there is more below the middle than above it.
      const pad = show('', { names: () => '\uE000\uE010\uE001' })
      const [, top, , bottom] = at(pad)
      const half = (from: number, to: number) => {
        let sum = 0
        for (let y = Math.round(from); y < to; y++)
          for (let x = 0; x < pad.width; x++) if ((pad.data[(y * pad.width + x) * 4] ?? 0) > 128) sum++
        return sum
      }
      const third = (bottom - top) / 3
      ok('the bottom one is full', half(bottom - third, bottom) > 1.4 * half(top, top + third))
    },
  'words worked out by the game replace those of the Thing': async () => {
    const { doc, files } = await room({ things: [words()], copies: [{ id: 'c_words', x: 160, y: 90 }] })
    const game = await play(doc, files)
    const wide = bounds(game.draw(), WHITE, 120) as [number, number, number, number]
    game.copy('c_words').shownText = 'HH'
    const less = bounds(game.draw(), WHITE, 120) as [number, number, number, number]
    near('half as wide', (less[2] - less[0]) / (wide[2] - wide[0]), 0.48, 0.05)
  },
  'a font of the project is used, and one that is broken is named and replaced': async () => {
    const { doc } = await room({
      things: [words({ content: 'HH', size: 40, height: 60, font: 'a_block' })],
      copies: [{ id: 'c_words', x: 160, y: 90 }],
    })
    const file = `assets/${'b'.repeat(64)}.ttf`
    const font: Asset = {
      ...{ id: 'a_block', name: 'Block', kind: 'font', file, bytes: 1, author: '', sourceUrl: '' },
      ...{ licence: 'CC0-1.0', origin: 'drawn' },
    }
    const game = await play({ ...doc, assets: [font] }, { a_block: blockFont() })
    is('missing', game.missing, [])
    // Two blocks of 20 x 28, side by side from the left of a box that is 100 wide.
    const block = bounds(game.draw(), WHITE, 111) as [number, number, number, number]
    is('two blocks', [block[0], block[2]], [110, 150])
    // The line they stand on may lie between two rows of pixels.
    near('as high as they are', block[3] - block[1], 28, 1)
    near('and nothing but blocks', count(game.draw(), WHITE, 111), 40 * 28, 40)
    game.end()
    const broken = await play({ ...doc, assets: [font] }, { a_block: new Blob(['not a font']) })
    is('named', broken.missing, ['a_block'])
    ok('drawn in another', count(broken.draw(), WHITE, 111) > 100)
  },
  'the view is whole and centred, with bars of the colour chosen': async () => {
    const { doc, files } = await oneRed(
      { x: 0, y: 0 },
      { pictures: { red: solid(400, 200, RED) }, doc: { barColour: '#00c800' } },
    )
    for (const [width, height, x, y] of [
      [500, 180, 90, 0],
      [320, 300, 0, 60],
    ] as const) {
      const game = await play(doc, files, { width, height })
      const shot = game.draw()
      is('the view', bounds(shot, RED), [x, y, x + 320, y + 180])
      is('the bars', count(shot, GREEN, 0), width * height - 320 * 180)
      is('toView', game.picture.toView({ x: x + 32, y: y + 18 }), { x: 32, y: 18 })
      game.end()
    }
  },
  'beside the bars the scene has its own colour, and so it has without bars': async () => {
    const { doc, files } = await oneRed({}, { doc: { barColour: '#00c800' } })
    for (const [width, height] of [
      [500, 180],
      [320, 300],
      [320, 180],
    ] as const) {
      const shot = (await play(doc, files, { width, height })).draw()
      const [left, top] = [(width - 320) / 2, (height - 180) / 2]
      shows(shot, left + 3, top + 3, BACK, `${width} x ${height}`)
      shows(shot, left + 316, top + 176, BACK, `${width} x ${height}`)
      is('the bars', count(shot, GREEN, 0), width * height - 320 * 180)
    }
  },
  'something removed is gone, and something fading out is still there': async () => {
    const { doc, files } = await oneRed()
    const game = await play(doc, files)
    const red = game.copy('c_red')
    red.removed = true
    is('gone', bounds(game.draw(), RED), null)
    game.world.copies = []
    game.world.ghosts = [{ copy: red, left: 15, total: 30 }]
    shows(game.draw(), 110, 70, [144, 32, 48], 'half gone')
  },
  'a highlight is drawn round the chosen Copy, but not for a pointer': async () => {
    const { doc, files } = await oneRed(
      {},
      {
        looks: { red: { shape: { kind: 'box', x: 0, y: 0, w: 20, h: 20 } } },
      },
    )
    const game = await play(doc, files)
    game.world.highlight = game.copy('c_red').serial
    const shot = game.draw()
    shows(shot, 99, 70, WHITE, 'the inner line')
    shows(shot, 97, 70, [20, 35, 30], 'the outer line')
    shows(shot, 121, 70, WHITE, 'the other side')
    shows(shot, 110, 70, RED, 'the inside')
    shows(game.draw(1, false), 99, 70, BACK, 'while a pointer is in use')
    shows(game.draw(1, true), 99, 70, WHITE, 'after a key')
  },
  'drawing changes nothing in the world': async () => {
    const { doc, files } = await room({
      pictures: { red: solid(20, 20, RED), set: fourTiles(16) },
      layers: [mapOf(() => 1)],
      copies: [{ id: 'c_red', x: 100, y: 60, fill: 40, angle: 20 }],
      things: [words()],
      doc: { tilesets: [setOf()] },
    })
    const game = await play(doc, files)
    const { game: project, ...state } = game.world
    const before = JSON.stringify([state, project.project])
    const freeze = (thing: unknown) => {
      if (typeof thing !== 'object' || thing === null || Object.isFrozen(thing)) return
      Object.freeze(thing)
      for (const part of Object.values(thing)) freeze(part)
    }
    freeze(state.copies)
    freeze(state.camera)
    freeze(state.speech)
    freeze(state.input)
    game.picture.play(game.world)
    game.draw(0.5)
    game.draw(1)
    const { game: after, ...now } = game.world
    is('the world', JSON.stringify([now, after.project]) === before, true)
  },
  'the background is that of the scene': async () => {
    const { doc, files } = await oneRed({}, { scene: { background: '#000000' } })
    shows((await play(doc, files)).draw(), 10, 10, BLACK, 'background', 0)
  },
}
