// How long drawing takes. Not a test: run measure.mjs on a quiet computer.
import { encodeCells, type Scene } from '@knockabout/model'
import { createSceneView } from '../../../src/presenter/render/index.ts'
import { layer, sourceOf } from './art.ts'
import { fourTiles, mapOf, setOf } from './pictures.ts'
import { type Drawing, type Room, room } from './room.ts'
import { type Game, newCanvas, play } from './shot.ts'
import { counts, pageSizes, pagesMB } from './watch-gl.ts'

const SIZE = { width: 1920, height: 1080 }
const VIEW = { viewSize: { width: 640, height: 360 } }
const speckled =
  (hue: number) =>
  (pen: CanvasRenderingContext2D): void => {
    pen.fillStyle = `hsl(${hue} 60% 50%)`
    pen.beginPath()
    pen.ellipse(
      pen.canvas.width / 2,
      pen.canvas.height / 2,
      pen.canvas.width / 2,
      pen.canvas.height / 2,
      0,
      0,
      7,
    )
    pen.fill()
    pen.fillStyle = `hsl(${hue + 40} 60% 30%)`
    for (let i = 0; i < 40; i++) pen.fillRect((i * 37) % pen.canvas.width, (i * 53) % pen.canvas.height, 5, 5)
  }
const middle = (list: number[]) => list.toSorted((a, b) => a - b)[Math.floor(list.length / 2)] as number
const worst = (list: number[]) => list.toSorted((a, b) => a - b)[Math.floor(list.length * 0.95)] as number
const round = (n: number) => Math.round(n * 100) / 100

/** Times play() and draw() for 120 steps, two drawings each, then with the graphics card made to finish. */
function measure(game: Game, move: (step: number) => void) {
  const gl = game.canvas.getContext('webgl2') as WebGL2RenderingContext
  const pixel = new Uint8Array(4)
  const finish = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel)
  const [steps, draws, whole]: number[][] = [[], [], []]
  let calls = 0
  for (let step = 0; step < 150; step++) {
    move(step)
    game.world.step++
    const a = performance.now()
    game.picture.play(game.world)
    const b = performance.now()
    const before = counts.draws
    game.picture.draw(game.world, 0.5, { highlight: false })
    const c = performance.now()
    calls = counts.draws - before
    game.picture.draw(game.world, 1, { highlight: false })
    finish()
    if (step < 30) continue // Warming up.
    steps?.push(b - a)
    draws?.push(c - b)
    whole?.push(performance.now() - c)
  }
  const of = (list: number[] = []) => ({ middle: round(middle(list)), worst: round(worst(list)) })
  return { play: of(steps), draw: of(draws), drawToFinish: of(whole), drawCalls: calls }
}
const crowd = (how: Partial<Parameters<typeof room>[0]> = {}): Promise<Room> =>
  room({
    pictures: Object.fromEntries(
      Array.from({ length: 10 }, (_, i): [string, Drawing] => [`p${i}`, [128, 128, speckled(i * 36)]]),
    ),
    looks: Object.fromEntries(Array.from({ length: 10 }, (_, i) => [`p${i}`, { density: 4 }])),
    copies: Array.from({ length: 1000 }, (_, i) => ({
      ...{ id: `c_p${i % 10}_${i}`, x: (i * 97) % 600, y: (i * 61) % 330 },
    })),
    scene: { width: 640, height: 360, cameraStart: { x: 320, y: 180 } },
    doc: VIEW,
    ...how,
  })
const wander = (game: Game) => (step: number) => {
  game.world.copies.forEach((copy, i) => {
    copy.before.x = copy.x
    copy.before.y = copy.y
    copy.x += Math.sin(step / 9 + i)
    copy.y += Math.cos(step / 7 + i)
    copy.snap = false
  })
}
const pan = (game: Game, far: number) => (step: number) => {
  game.world.cameraBefore = { ...game.world.camera }
  game.world.camera = { x: 320 + ((step * 24) % far), y: 180 + ((step * 7) % 900) }
  game.world.cameraSnap = false
}

export const speed: Record<string, () => Promise<object>> = {
  async 'graphics card'() {
    const gl = document.createElement('canvas').getContext('webgl2') as WebGL2RenderingContext
    const info = gl.getExtension('WEBGL_debug_renderer_info')
    return { name: gl.getParameter(info?.UNMASKED_RENDERER_WEBGL ?? gl.RENDERER) as string }
  },
  async '1,000 Copies, flat'() {
    const { doc, files } = await crowd()
    const game = await play(doc, files, SIZE)
    return measure(game, wander(game))
  },
  async '1,000 Copies, isometric'() {
    const { doc, files } = await crowd({
      copies: Array.from({ length: 1000 }, (_, i) => ({
        ...{ id: `c_p${i % 10}_${i}`, x: 200 + ((i * 97) % 640), y: 200 + ((i * 61) % 640) },
      })),
      scene: {
        view: { kind: 'isometric', tile: { width: 32, height: 32 } },
        ...{ width: 1024, height: 1024, cameraStart: { x: 520, y: 520 } },
      },
    })
    const game = await play(doc, files, SIZE)
    return measure(game, wander(game))
  },
  async 'near 128 MB'() {
    const many = 64
    const { doc, files } = await room({
      pictures: Object.fromEntries(
        Array.from({ length: many }, (_, i): [string, Drawing] => [`p${i}`, [600, 600, speckled(i * 5)]]),
      ),
      looks: Object.fromEntries(Array.from({ length: many }, (_, i) => [`p${i}`, { density: 4 }])),
      copies: Array.from({ length: many * 4 }, (_, i) => ({
        ...{ id: `c_p${i % many}_${i}`, x: (i * 97) % 500, y: (i * 61) % 230 },
      })),
      doc: VIEW,
      scene: { cameraStart: { x: 320, y: 180 } },
    })
    const start = performance.now()
    const game = await play(doc, files, SIZE)
    const load = Math.round(performance.now() - start)
    const MB = Math.round(pagesMB())
    return { MB, pages: pageSizes().length, load, ...measure(game, wander(game)) }
  },
  async 'a map of 500 x 200 tiles, moving'() {
    const { doc, files } = await room({
      pictures: { set: fourTiles(64) },
      layers: [
        mapOf((i) => (i % 4) + 1, 500, 200),
        layer('l_two', {
          tiles: {
            ...{ tileset: 'u_set', columns: 500, rows: 200 },
            cells: encodeCells(Array.from({ length: 100_000 }, (_, i) => (i % 3 === 0 ? 2 : 0))),
          },
        }),
      ],
      scene: {
        view: { kind: 'flat', tile: { width: 16, height: 16 } },
        ...{ width: 8000, height: 3200, cameraStart: { x: 320, y: 180 } },
      },
      doc: { ...VIEW, tilesets: [setOf({ tileWidth: 64, tileHeight: 64, density: 4 })] },
    })
    const game = await play(doc, files, SIZE)
    return measure(game, pan(game, 7000))
  },
  async 'Stage: one Copy dragged over a map of 500 x 200 tiles'() {
    const { doc, files } = await room({
      pictures: { set: fourTiles(64), red: [40, 40, '#ff0000'] },
      layers: [mapOf((i) => (i % 4) + 1, 500, 200)],
      copies: Array.from({ length: 300 }, (_, i) => ({ id: `c_red_${i}`, x: i * 20, y: 100 })),
      scene: { view: { kind: 'flat', tile: { width: 16, height: 16 } }, width: 8000, height: 3200 },
      doc: { ...VIEW, tilesets: [setOf({ tileWidth: 64, tileHeight: 64, density: 4 })] },
    })
    const canvas = newCanvas(1200, 800)
    const view = createSceneView(canvas, sourceOf(files))
    const ready = new Promise<void>((done) => view.on('assetsReady', done))
    view.resize(1200, 800, 1)
    view.setCamera({ x: 600, y: 400, zoom: 1 })
    view.update(doc, doc.firstScene)
    await ready
    const [scene] = doc.scenes as [Scene]
    const times: number[] = []
    for (let i = 0; i < 60; i++) {
      const copies = scene.copies.map((copy, at) => (at === 5 ? { ...copy, x: i } : copy))
      const start = performance.now()
      view.update({ ...doc, scenes: [{ ...scene, copies }] }, scene.id)
      await Promise.resolve()
      times.push(performance.now() - start)
      await new Promise((done) => setTimeout(done))
    }
    view.destroy()
    canvas.remove()
    return { middle: round(middle(times)), worst: round(worst(times)) }
  },
}
