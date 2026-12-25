// The editor's Stage, and a lost graphics context.
import type { Expr, Scene } from '@knockabout/model'
import type { SceneCanvas } from '../../../src/api.ts'
import { createSceneView } from '../../../src/presenter/render/index.ts'
import { layer, sourceOf, thing } from './art.ts'
import { fourTiles, mapOf, setOf } from './pictures.ts'
import { type Room, room, solid } from './room.ts'
import {
  BACK,
  BLUE,
  bounds,
  count,
  GREEN,
  is,
  near,
  newCanvas,
  ok,
  play,
  RED,
  type Rgb,
  read,
  type Shot,
  shows,
  WHITE,
  wait,
} from './shot.ts'
import { counts, pagesMB, textures } from './watch-gl.ts'
import { at, ground, LEFT, yard } from './yard.ts'

const open: (() => void)[] = []
export const closeStages = () => {
  for (const end of open.splice(0)) end()
}
interface Stage {
  view: SceneCanvas
  canvas: HTMLCanvasElement
  shot(): Promise<Shot>
}
async function stage({ doc, files }: Room, width = 320, height = 180, ratio = 1): Promise<Stage> {
  const canvas = newCanvas(width, height)
  const view = createSceneView(canvas, sourceOf(files))
  open.push(() => {
    view.destroy()
    canvas.remove()
  })
  const ready = new Promise<void>((done) => view.on('assetsReady', done))
  view.resize(width, height, ratio)
  view.setCamera({ x: 160, y: 90, zoom: 1 })
  view.update(doc, doc.firstScene)
  await ready
  return {
    view,
    canvas,
    async shot() {
      await Promise.resolve()
      return read(canvas)
    },
  }
}
const simple = (more = {}) =>
  room({
    pictures: { red: solid(40, 40, RED), green: solid(20, 20, GREEN) },
    layers: [layer('l_main'), layer('l_top')],
    copies: [
      { id: 'c_red', x: 100, y: 60 },
      { id: 'c_green', layer: 'l_top', x: 110, y: 70 },
    ],
    ...more,
  })
const lose = (canvas: HTMLCanvasElement) =>
  (canvas.getContext('webgl2') as WebGL2RenderingContext).getExtension(
    'WEBGL_lose_context',
  ) as WEBGL_lose_context

/** How many frames the page asks for in half a second, by whoever. */
const framesAsked = async () => {
  const real = window.requestAnimationFrame
  let asked = 0
  window.requestAnimationFrame = (then) => {
    asked++
    return real(then)
  }
  await wait(500)
  window.requestAnimationFrame = real
  return asked
}

export const stages = {
  'where nothing changes, no frames are asked for': async () => {
    const { view, shot } = await stage(await simple())
    await shot()
    await wait(300)
    is('by a Stage', await framesAsked(), 0)
    view.setCamera({ x: 170, y: 90, zoom: 1 })
    await shot()
    is('after a change', await framesAsked(), 0)
    view.playJuice({ preset: 'hit', strength: 3 }, 'c_red')
    ok('some while something moves', (await framesAsked()) > 3)
    await wait(1500)
    is('and none after it', await framesAsked(), 0)
    // A running game is drawn by the runtime, so its picture asks for none by itself.
    const { doc, files } = await simple()
    const game = await play(doc, files)
    game.draw()
    is('by the picture of a game', await framesAsked(), 0)
  },
  'the Stage shows the scene as it was placed, with the camera, the zoom and the pixel ratio': async () => {
    const { view, canvas, shot } = await stage(await simple())
    is('as placed', bounds(await shot(), RED), [100, 60, 140, 100])
    view.setCamera({ x: 120, y: 80, zoom: 3 })
    is('three times', bounds(await shot(), RED, 111), [100, 30, 220, 150])
    view.resize(320, 180, 2)
    is('twice the pixels', bounds(await shot(), RED, 111), [200, 60, 440, 300])
    is('the canvas', [canvas.width, canvas.height], [640, 360])
  },
  'the Stage and Play draw the same': async () => {
    const made = await simple({
      pictures: { red: solid(40, 40, RED), green: solid(20, 20, GREEN), set: fourTiles(16) },
      layers: [mapOf((i) => (i % 7) % 5), layer('l_top')],
      scene: { view: { kind: 'flat', tile: { width: 16, height: 16 } } },
      doc: { tilesets: [setOf()] },
    })
    const one = await (await stage(made)).shot()
    const two = (await play(made.doc, made.files)).draw()
    let differ = 0
    one.data.forEach((n, i) => {
      if (Math.abs(n - (two.data[i] as number)) > 3) differ++
    })
    is('bytes that differ', differ, 0)
  },
  'an edit is drawn before the page is shown again': async () => {
    const made = await simple()
    const { view, shot } = await stage(made)
    const [scene] = made.doc.scenes as [(typeof made.doc.scenes)[0]]
    const copies = scene.copies.map((copy) => (copy.id === 'c_red' ? { ...copy, x: 200 } : copy))
    view.update({ ...made.doc, scenes: [{ ...scene, copies }] }, scene.id)
    is('moved', bounds(await shot(), RED), [200, 60, 240, 100])
  },
  'words that hold a formula are worked out on the Stage': async () => {
    const text = (content: Expr) =>
      room({
        things: [
          thing('t_words', [], {
            kind: 'text',
            text: { content, size: 20, colour: '#ffffff', align: 'left', width: 200, height: 30 },
          }),
        ],
        copies: [{ id: 'c_words', x: 160, y: 90 }],
        doc: { values: [{ id: 'v_n', name: 'n', type: 'number', start: 7 }] },
      })
    const plain = await (await stage(await text('HH7'))).shot()
    closeStages()
    const { view, shot } = await stage(await text({ f: '"HH" & [v_n]' }))
    const got = await shot()
    is(
      'the same letters',
      got.data.every((n, i) => n === plain.data[i]),
      true,
    )
    ok('and there are some', count(got, WHITE) > 50)
    view.setOverlay([])
  },
  'hidden layers are neither drawn nor picked': async () => {
    const made = await simple()
    const { view, shot } = await stage(made)
    const point = { x: 115, y: 75 }
    is('both', view.pick(point), [
      { kind: 'copy', placement: 'c_green' },
      { kind: 'copy', placement: 'c_red' },
    ])
    view.update(made.doc, made.doc.firstScene, { hiddenLayers: ['l_top'] })
    is('one', view.pick(point), [{ kind: 'copy', placement: 'c_red' }])
    is('no green', count(await shot(), GREEN), 0)
    view.setCamera({ x: 120, y: 80, zoom: 2 })
    is('with the zoom', view.pick({ x: 161, y: 91 }).length, 1)
    is('just outside', view.pick({ x: 119, y: 91 }).length, 0)
    is('just inside', view.pick({ x: 121, y: 91 }).length, 1)
  },
  'blocks and Copies of a hidden layer are not picked, and what is behind them is': async () => {
    const made = await yard(
      [ground([[10, 10, 0, 2]]), ground([[10, 10, 32, 2]], 0, { id: 'l_high' })],
      [{ id: 'c_man', x: 336, y: 336, height: 64 }],
    )
    const { view } = await stage(made)
    view.setCamera({ x: 320, y: 320, zoom: 1 })
    const { doc } = made
    const block = (id: string, height: number) => ({
      kind: 'block',
      layer: id,
      column: 10,
      row: 10,
      at: height,
    })
    const man = { kind: 'copy', placement: 'c_man' }
    // The upper cube is met from 32 to 64 high, and the lower one below it.
    const [x, high] = at(336, 336, 64)
    const low = at(336, 352, 16)[1]
    const left = at(336, 352)[0]
    is('the man on the upper cube', view.pick({ x, y: high - 4 })[0], man)
    is('the side of the upper cube', view.pick({ x: left, y: at(336, 352, 48)[1] })[0], block('l_high', 32))
    is('the side of the lower cube', view.pick({ x: left, y: low })[0], block('l_main', 0))
    const kinds = (point: { x: number; y: number }) =>
      view.pick(point).map((hit) => (hit.kind === 'block' ? hit.layer : hit.kind))
    view.update(doc, doc.firstScene, { hiddenLayers: ['l_high'] })
    ok('no upper cube', !kinds({ x: left, y: at(336, 352, 48)[1] }).includes('l_high'))
    is('the lower one is still there', kinds({ x: left, y: low }), ['l_main'])
    view.update(doc, doc.firstScene, { hiddenLayers: ['l_main'] })
    is('not the man, but the cube he stood on', kinds({ x, y: high - 4 }), ['l_high'])
    is('nor the lower cube', kinds({ x: left, y: low }), [])
    // A layer that the game itself does not show.
    const [scene] = doc.scenes as [Scene]
    const layers = scene.layers.map((l) => (l.id === 'l_high' ? { ...l, visible: false } : l))
    view.update({ ...doc, scenes: [{ ...scene, layers }] }, doc.firstScene)
    ok('nor one that is not visible', !kinds({ x: left, y: at(336, 352, 48)[1] }).includes('l_high'))
  },
  'every layer keeps its place in the frame of the game, however the Stage is moved': async () => {
    const sizes = { red: solid(40, 40, RED), green: solid(20, 20, GREEN), blue: solid(30, 30, BLUE) }
    for (const kind of ['flat', 'isometric'] as const) {
      const made = await room({
        pictures: sizes,
        layers: [
          layer('l_far', { parallax: { x: 0.5, y: 0.25 } }),
          layer('l_main'),
          layer('l_hud', { fixed: true }),
        ],
        copies: [
          { id: 'c_blue', layer: 'l_far', x: 260, y: 97.5 },
          { id: 'c_red', layer: 'l_main', x: 420, y: 250 },
          { id: 'c_green', layer: 'l_hud', x: 10, y: 10 },
        ],
        scene: { view: { kind, tile: { width: 32, height: 32 } }, cameraStart: { x: 400, y: 240 } },
      })
      // The point of the picture at the middle of the game's view, and the place of each Copy in that view.
      const middle = kind === 'flat' ? { x: 400, y: 240 } : { x: 160, y: 320 }
      const corner = { x: middle.x - 160, y: middle.y - 90 }
      const red = kind === 'flat' ? { x: 420, y: 250 } : { x: 170, y: 335 }
      const places = {
        c_blue: { x: 260 - corner.x / 2, y: 97.5 - corner.y / 4, side: 30, colour: BLUE },
        c_red: { x: red.x - corner.x, y: red.y - corner.y, side: 40, colour: RED },
        c_green: { x: 10, y: 10, side: 20, colour: GREEN },
      }
      const game = (await play(made.doc, made.files)).draw()
      const { view, shot } = await stage(made, 600, 400)
      for (const [zoom, dx, dy] of [
        [1, 0, 0],
        [1, 60, -40],
        [2, -80, -50],
      ] as const) {
        // Panned by dx, dy on the picture.
        const ground = kind === 'flat' ? { x: dx, y: dy } : { x: dy + dx / 2, y: dy - dx / 2 }
        view.setCamera({ x: 400 + ground.x, y: 240 + ground.y, zoom })
        const now = await shot()
        for (const [id, { x, y, side, colour }] of Object.entries(places)) {
          const left = (x - 160 - dx) * zoom + 300
          const top = (y - 90 - dy) * zoom + 200
          const what = `${id}, ${kind}, zoom ${zoom}, moved ${dx}, ${dy}`
          const cut = (n: number, most: number) => Math.min(most, Math.max(0, n))
          const wanted = [
            cut(left, 600),
            cut(top, 400),
            cut(left + side * zoom, 600),
            cut(top + side * zoom, 400),
          ]
          const seen =
            (wanted[0] as number) < (wanted[2] as number) && (wanted[1] as number) < (wanted[3] as number)
          const got = bounds(now, colour, 111)
          if (seen) {
            for (const [i, n] of wanted.entries()) near(what, got?.[i] ?? -1, n, zoom === 1 ? 0 : 1)
          }
          if (!seen) is(what, got, null)
          if (dx === 0) is(`in Play, ${what}`, bounds(game, colour, 111), [x, y, x + side, y + side])
          if (!seen) continue
          const inside = { x: left + (side * zoom) / 2, y: top + (side * zoom) / 2 }
          ok(
            `picked, ${what}`,
            view.pick(inside).some((hit) => hit.kind === 'copy' && hit.placement === id),
          )
          // In an isometric scene what is picked is the solid, a diamond that is wider than this picture.
          if (kind === 'isometric' && id === 'c_red') continue
          const outside = { x: left - side * zoom * 0.75, y: inside.y }
          ok(
            `not beside it, ${what}`,
            !view.pick(outside).some((hit) => hit.kind === 'copy' && hit.placement === id),
          )
        }
      }
    }
  },
  'faded scenery can be shown: all of it, or what hides one Copy': async () => {
    const made = await yard(
      [
        ground([
          [10, 10, 0, 2],
          [10, 10, 32, 2],
          [13, 8, 0, 2],
          [13, 8, 32, 2],
        ]),
      ],
      [
        { id: 'c_man_1', x: 311, y: 311 },
        { id: 'c_man_2', x: 13 * 32 - 9, y: 8 * 32 - 9 },
      ],
      { fadeFor: ['t_man'] },
    )
    const { view, shot } = await stage(made)
    view.setCamera({ x: 320, y: 320, zoom: 1 })
    const [x1, y1] = at(330, 352, 8)
    const [x2, y2] = at(13 * 32 + 10, 9 * 32, 8)
    const see = async () => {
      const now = await shot()
      return [now.at(x1, y1)[0], now.at(x2, y2)[0]].map((red) => red > 150)
    }
    is('none', await see(), [true, true])
    for (const [which, wanted] of [
      ['all', [false, false]],
      [['c_man_1'], [false, true]],
      [['c_man_2'], [true, false]],
      [[], [true, true]],
    ] as const) {
      view.update(made.doc, made.doc.firstScene, { showFading: which === 'all' ? which : [...which] })
      is(`for ${which}`, await see(), wanted)
    }
  },
  'low walls show only the tops of blocks, on their base': async () => {
    const made = await yard([ground([[10, 10, 0, 2]])])
    const { view, shot } = await stage(made)
    view.setCamera({ x: 320, y: 320, zoom: 1 })
    shows(await shot(), ...at(336, 336, 32), WHITE, 'as it is')
    view.update(made.doc, made.doc.firstScene, { lowWalls: true })
    const low = await shot()
    shows(low, ...at(336, 336, 4), WHITE, 'its top, 4 above the ground')
    shows(low, ...at(330, 330, 30), GREEN, 'the floor where it stood')
    // Four units under each of 32 columns, less a softened edge.
    near('a thin side', count(low, LEFT, 60), 32 * 4, 40)
    shows(low, at(320, 352)[0] + 2, at(320, 352)[1] + 3, GREEN, 'nothing hangs from its corner')
    is('picked as a block', view.pick({ x: at(336, 336, 16)[0], y: at(336, 336, 16)[1] })[0], {
      ...{ kind: 'block', layer: 'l_main', column: 10, row: 10, at: 0 },
    })
  },
  'lines, fills and labels of the editor lie on top, in canvas pixels': async () => {
    const { view, shot } = await stage(await simple(), 320, 180, 2)
    const square = [
      { x: 100, y: 60 },
      { x: 140, y: 60 },
      { x: 140, y: 100 },
      { x: 100, y: 100 },
    ]
    view.setOverlay([
      { id: 'a', points: square, closed: true, fill: '#0000ff' },
      {
        id: 'b',
        points: [
          { x: 10, y: 20 },
          { x: 90, y: 20 },
        ],
        closed: false,
        line: '#ffffff',
        width: 4,
      },
      {
        id: 'c',
        points: [
          { x: 10, y: 40 },
          { x: 90, y: 40 },
        ],
        closed: false,
        line: '#ffffff',
        width: 4,
        dashed: true,
      },
      { id: 'd', points: [{ x: 200, y: 100 }], closed: false, label: 'Door' },
    ])
    const got = await shot()
    is('the fill', bounds(got, BLUE), [200, 120, 280, 200])
    const row = (y: number) => {
      let n = 0
      for (let x = 20; x < 180; x++) if (got.at(x, y)[0] > 200) n++
      return n
    }
    is('a line', row(40), 160)
    near('dashes', row(80), 80, 12)
    shows(got, 100, 37, WHITE, 'its width')
    shows(got, 100, 45, BACK, 'and no more')
    let letters = 0
    for (let y = 160; y < 200; y++) for (let x = 396; x < 470; x++) if (got.at(x, y)[0] > 200) letters++
    ok(`the label: ${letters}`, letters > 30)
    view.setOverlay([])
    is('gone again', count(await shot(), BLUE), 0)
  },
  'the grid and footprints': async () => {
    const made = await simple({ scene: { view: { kind: 'flat', tile: { width: 32, height: 32 } } } })
    const { view, shot } = await stage(made)
    const plain = await shot()
    view.update(made.doc, made.doc.firstScene, { grid: true })
    const grid = await shot()
    const changed = (y: number) => {
      const at: number[] = []
      for (let x = 0; x < 320; x++) if (String(grid.at(x, y)) !== String(plain.at(x, y))) at.push(x)
      return new Set(at.map((x) => Math.round(x / 32)))
    }
    ok('a line for each cell', changed(16).size >= 10)
    view.update(made.doc, made.doc.firstScene, { footprints: true })
    const tape: Rgb = [0xff, 0xc2, 0x3d]
    const box = bounds(await shot(), tape, 90) as [number, number, number, number]
    ok(`round the shapes: ${box}`, box[0] < 101 && box[2] < 142 && box[1] < 61)
  },
  'juice can be tried out on the Stage': async () => {
    const { view, shot } = await stage(await simple())
    const before = await shot()
    const flash = { colour: '#ffffff', seconds: 0.25 }
    view.playJuice({ preset: 'hit', strength: 3, parts: { flash, squash: null, burst: null } }, 'c_red')
    let brightest = 0
    let moved = false
    for (let i = 0; i < 12; i++) {
      await new Promise(requestAnimationFrame)
      const now = await shot()
      brightest = Math.max(brightest, now.at(104, 64)[1])
      if (bounds(now, GREEN, 40)?.[0] !== 110) moved = true
    }
    ok(`it flashed: ${brightest}`, brightest > 100)
    ok('and nothing shook', !moved)
    await wait(600)
    view.setOverlay([]) // Draws it again: a canvas can only be read just after it is drawn.
    const after = await shot()
    is(
      'and it is over',
      after.data.every((n, i) => n === before.data[i]),
      true,
    )
  },
  'after destroy() nothing is left on the graphics card': async () => {
    const before = textures.size
    const { view, canvas } = await stage(await simple())
    ok('there was something', pagesMB() > 0 && textures.size > before)
    view.destroy()
    is('pages', pagesMB(), 0)
    canvas.remove()
  },
  'a lost graphics context comes back with every picture, in Play': async () => {
    const made = await simple()
    const game = await play(made.doc, made.files)
    const before = game.draw()
    const lost = lose(game.canvas)
    lost.loseContext()
    await wait(50)
    game.draw()
    lost.restoreContext()
    await wait(700)
    const after = game.draw()
    is('red', bounds(after, RED), bounds(before, RED))
    is(
      'the same',
      after.data.every((n, i) => n === before.data[i]),
      true,
    )
  },
  'painting a few cells shows them at once, and leaves the pictures alone': async () => {
    const { doc, files } = await room({
      pictures: { set: fourTiles(16) },
      layers: [mapOf(() => 1)],
      scene: { view: { kind: 'flat', tile: { width: 16, height: 16 } } },
      doc: { tilesets: [setOf()] },
    })
    const { view, shot } = await stage({ doc, files })
    shows(await shot(), 100, 100, RED)
    const { uploads } = counts
    // As the editor does it: all that has not changed is the same object as before.
    const [scene] = doc.scenes as [Scene]
    const layers = [mapOf((i) => (i === 0 ? 1 : 2))]
    view.update({ ...doc, scenes: [{ ...scene, layers }] }, doc.firstScene)
    const after = await shot()
    shows(after, 8, 8, RED, 'the cell left alone')
    shows(after, 100, 100, GREEN, 'the cells changed')
    is('pictures sent again', counts.uploads - uploads, 0)
  },
  'a lost graphics context comes back on the Stage, which says so': async () => {
    const { view, canvas, shot } = await stage(await simple())
    const before = await shot()
    const told: string[] = []
    for (const event of ['contextLost', 'contextRestored', 'assetsReady'] as const)
      view.on(event, () => told.push(event))
    const lost = lose(canvas)
    lost.loseContext()
    await wait(50)
    lost.restoreContext()
    await wait(700)
    is('told', told, ['contextLost', 'contextRestored', 'assetsReady'])
    view.setCamera({ x: 160, y: 90, zoom: 1 })
    is(
      'the same',
      (await shot()).data.every((n, i) => n === before.data[i]),
      true,
    )
  },
}
