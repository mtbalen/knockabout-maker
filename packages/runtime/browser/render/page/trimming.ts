// The clear edges of a frame are not packed, and nobody can see that. Each figure is drawn twice: as it is, and with an almost clear
// pixel in each corner, which keeps it whole.
import type { Juice, Look, ProjectDoc } from '@knockabout/model'
import type { EdgeRecord } from '../../../src/api.ts'
import { recordEdges } from '../../../src/edge-record.ts'
import { clearEdges, pictureMemory } from '../../../src/picture-memory.ts'
import { type Pen, sourceOf } from './art.ts'
import { room } from './room.ts'
import { BACK, count, css, is, near, ok, play, RED, type Shot } from './shot.ts'
import { pagesMB } from './watch-gl.ts'

const [WIDE, HIGH] = [96, 80]
/** Two frames side by side. Each has soft and hard edges, and clear ones that differ on all four sides. */
const figure =
  (whole: boolean) =>
  (pen: Pen): void => {
    for (const [x, y] of [
      [0, 0],
      [WIDE, 9],
    ] as const) {
      pen.save()
      pen.translate(x, y)
      pen.fillStyle = 'rgb(255 0 0)'
      pen.fillRect(21, 13, 30, 41)
      pen.fillStyle = 'rgb(0 200 90)'
      pen.beginPath()
      pen.ellipse(47.3, 39.6, 22.4, 17.2, 0.6, 0, 7)
      pen.fill()
      pen.fillStyle = 'rgb(255 255 255 / 40%)'
      pen.fillRect(17, 30, 9, 3)
      pen.restore()
    }
    if (!whole) return
    pen.fillStyle = `rgb(${BACK.join(' ')} / 0.4%)`
    for (const x of [0, WIDE - 1, WIDE, 2 * WIDE - 1]) for (const y of [0, HIGH - 1]) pen.fillRect(x, y, 1, 1)
  }
const both = async (density: number, look: Partial<Look>, picture: ProjectDoc['picture'], k: number) => {
  const games = []
  const MB: number[] = []
  for (const whole of [false, true]) {
    const frame = (x: number) => ({ image: 'a_figure', x, y: 0, w: WIDE, h: HIGH })
    const made = await room({
      pictures: { figure: [2 * WIDE, HIGH, figure(whole)] },
      looks: {
        figure: {
          ...{ density, anchor: { x: 31 / density, y: 57 / density }, fps: 60 },
          facings: [{ frames: [frame(0), frame(WIDE)] }],
          ...look,
        },
      },
      copies: [{ id: 'c_figure', x: 160, y: 90 }],
      doc: { picture },
    })
    const before = pagesMB()
    games.push(await play(made.doc, made.files, { width: 320 * k, height: 180 * k }))
    MB.push(pagesMB() - before)
  }
  // Only pages with smaller copies are counted.
  if (picture === 'smooth') ok(`${MB} MB`, (MB[0] as number) < (MB[1] as number))
  return games as [Awaited<ReturnType<typeof play>>, Awaited<ReturnType<typeof play>>]
}
/** The most that any pixel differs. The dots in the corners may show as 1. */
const apart = (a: Shot, b: Shot) => {
  let most = 0
  for (let i = 0; i < a.data.length; i++)
    most = Math.max(most, Math.abs((a.data[i] as number) - (b.data[i] as number)))
  return most
}
/** A graphics card puts corners on a fine grid of its own, so a picture that is turned or scaled may shift by a sixteenth of a pixel. */
const ROUNDING = 20
const POSES = [
  {},
  { angle: 90 },
  { angle: 37, flipX: true },
  { flipX: true },
  { flipY: true, size: 150 },
  { size: 62 },
  { size: 230, angle: 200, flipY: true },
  { size: 33, flipX: true },
  { fill: 60 },
  { fill: 35, flipX: true, flipY: true },
  { fill: 8 },
  { fill: 85, size: 150, angle: 15 },
  { opacity: 45, size: 117 },
]
const FLASH: Juice = {
  ...{ preset: 'hit', strength: 5 },
  parts: {
    shake: null,
    squash: { percent: 40, seconds: 0.4, first: 'flat' },
    flash: { colour: '#ffffff', seconds: 0.25 },
    burst: null,
    sound: null,
  },
}
const compare = async (
  density: number,
  k: number,
  picture: ProjectDoc['picture'],
  look: Partial<Look> = {},
) => {
  const games = await both(density, look, picture, k)
  const wrong: string[] = []
  let seen = 0
  const check = (what: string, exact = false) => {
    const [a, b] = games.map((game) => game.draw(0.5)) as [Shot, Shot]
    const most = apart(a, b)
    seen = Math.max(seen, a.width * a.height - count(a, BACK, 6))
    if (most > (exact ? 1 : ROUNDING)) wrong.push(`${what}: ${most}`)
  }
  POSES.forEach((pose, i) => {
    for (const game of games) {
      Object.assign(game.copy('c_figure'), {
        ...{ angle: 0, flipX: false, flipY: false, size: 100, fill: 100, opacity: 100 },
        ...pose,
      })
      Object.assign(game.copy('c_figure'), { x: 160 + (i * 0.37) / k, y: 90 + (i * 0.61) / k, snap: true })
      Object.assign(game.copy('c_figure'), { lookStep: i % 2 })
    }
    const plain = !('size' in pose) && !(Number('angle' in pose && pose.angle) % 90)
    check(JSON.stringify(pose), picture === 'pixel' || (plain && density === k))
  })
  // Flashing as a silhouette, and squashed.
  for (const game of games)
    game.step(1, (world) => {
      const copy = game.copy('c_figure')
      Object.assign(copy, { onScreen: true, fill: 100, size: 100, angle: 12, opacity: 100 })
      world.juiceCues = [
        {
          ...{ step: world.step, rule: 'r_1', action: 'x_trim', copy: copy.serial, juice: FLASH },
          ...{ x: copy.x, y: copy.y, height: 0, layer: copy.layer },
        },
      ]
    })
  check('flashing and squashed')
  for (const game of games) game.end()
  ok('something was drawn', seen > 100)
  is(`density ${density}, ${k} pixels a unit, ${picture}`, wrong, [])
}

export const trimming = {
  'a smooth picture without its clear edges looks the same': async () => {
    for (const [density, k] of [
      [1, 1],
      [2, 2],
      [2, 1.37],
      // Kept at half size and at a quarter.
      [4, 2],
      [4, 1],
    ] as const)
      await compare(density, k, 'smooth')
  },
  'and so does one in a pixel project': async () => {
    for (const [density, k] of [
      [1, 1],
      [1, 3],
      [2, 2],
    ] as const)
      await compare(density, k, 'pixel')
  },
  'fill counts the clear edges, from every side': async () => {
    for (const fillFrom of ['bottom', 'top', 'left', 'right'] as const) {
      await compare(2, 2, 'smooth', { fillFrom })
      await compare(1, 2, 'pixel', { fillFrom })
    }
  },
  'a frame with nothing on it draws nothing, and is not missing': async () => {
    const { doc, files } = await room({
      pictures: { none: [64, 64, () => {}], red: [16, 16, css(RED)] },
      copies: [
        { id: 'c_none', x: 20, y: 20 },
        { id: 'c_red', x: 200, y: 20 },
      ],
    })
    const game = await play(doc, files)
    is('missing', game.missing, [])
    const shot = game.draw()
    is('only the red one', shot.width * shot.height - count(shot, BACK, 1), 256)
  },
  'an exported game takes its record of the clear edges, and measures whatever it does not fit': async () => {
    const roomOf = async (draw: (pen: Pen) => void, frames = 2) => {
      const frame = (x: number) => ({ image: 'a_figure', x, y: 0, w: WIDE, h: HIGH })
      const both = [frame(0), frame(WIDE)]
      return room({
        pictures: { figure: [2 * WIDE, HIGH, draw] },
        looks: { figure: { density: 2, facings: [{ frames: both.slice(0, frames) }] } },
        copies: [{ id: 'c_figure', x: 160, y: 90 }],
      })
    }
    const { doc, files } = await roomOf(figure(false))
    const record = (await recordEdges(doc, sourceOf(files))) as EdgeRecord
    is(
      'frames in it',
      Object.values(record.pictures).map((numbers) => numbers.length),
      [16],
    )
    /** How often a picture is read back while loading, the MB, and what shows. */
    const open = async (given: Record<string, Blob>, edges: unknown) => {
      const proto = CanvasRenderingContext2D.prototype
      const real = proto.getImageData
      let reads = 0
      proto.getImageData = function (...args: Parameters<typeof real>) {
        reads++
        return real.apply(this, args)
      }
      const before = pagesMB()
      try {
        const game = await play(doc, { ...sourceOf(given), edges } as never, { width: 640, height: 360 })
        const [loading, MB] = [reads, pagesMB() - before]
        const shot = game.draw()
        game.end()
        return { loading, MB, shot }
      } finally {
        proto.getImageData = real
      }
    }
    const plain = await open(files, undefined)
    is('without a record it is measured', plain.loading, 1)
    const quick = await open(files, record)
    is('with one it is not', [quick.loading, quick.MB, apart(quick.shot, plain.shot)], [0, plain.MB, 0])

    const changed = structuredClone(record)
    // A box of one pixel, which would cut nearly everything away.
    for (const numbers of Object.values(changed.pictures)) numbers.splice(4, 4, 0, 0, 1, 1)
    const one = await roomOf(figure(false), 1)
    const wrong = {
      ...{
        'one that was changed': changed,
        'one with some frames': await recordEdges(one.doc, sourceOf(one.files)),
      },
      ...{ 'no numbers': { sum: record.sum }, words: 'edges', null: null },
    }
    for (const [what, edges] of Object.entries(wrong)) {
      const { loading, MB, shot } = await open(files, edges)
      is(what, [loading, MB, apart(shot, plain.shot)], [1, plain.MB, 0])
    }
    // The same record beside a picture that fills its frames.
    const full = await roomOf((pen) => {
      pen.fillStyle = css(RED)
      pen.fillRect(0, 0, 2 * WIDE, HIGH)
    })
    const other = await open(full.files, record)
    is('another picture is measured', other.loading, 1)
    is('and whole', count(other.shot, RED, 3), WIDE * HIGH)
  },
  'the memory counted is the memory taken': async () => {
    const { doc, files } = await room({
      pictures: { figure: [2 * WIDE, HIGH, figure(false)] },
      looks: { figure: { density: 2 } },
      copies: [{ id: 'c_figure', x: 160, y: 90 }],
    })
    const before = pagesMB()
    await play(doc, files, { width: 640, height: 360 })
    const taken = pagesMB() - before
    const scene = doc.scenes[0]?.id ?? ''
    const edges = await clearEdges(doc, scene, sourceOf(files))
    near('MB', pictureMemory(doc, scene, edges), taken, 0.0001)
    ok('and less than whole', pictureMemory(doc, scene) > taken * 1.1)
  },
}
