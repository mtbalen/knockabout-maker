// A running game on a computer too slow for it is drawn with fewer pixels. The clock is ours, so that every computer is as slow as the
// case says.
import type { ProjectDoc, Thing } from '@knockabout/model'
import { room, solid } from './room.ts'
import { BACK, BLUE, type Game, GREEN, is, near, ok, play, RED, read, type Shot, shows } from './shot.ts'
import { counts, shaders } from './watch-gl.ts'

const VIEW = { width: 320, height: 180 }
/** Large enough for letters of 12 units at half the pixels. */
const SHOWN = { width: 960, height: 540 }

const COPIES = [
  { id: 'c_red', x: 20, y: 20 },
  { id: 'c_green', x: 200, y: 100 },
  { id: 'c_blue', x: 100, y: 130 },
]
const WORDS = { id: 'c_words', x: 100, y: 60 }
const words = (size: number) =>
  ({
    ...{ id: 't_words', name: 'Words', kind: 'text', looks: [], traits: [], values: [] },
    text: { content: 'Hello', size, colour: '#ffffff', align: 'left', width: 80, height: 20 },
  }) as unknown as Thing
const scene = (doc: Partial<ProjectDoc> = {}, more: Partial<Parameters<typeof room>[0]> = {}) =>
  room({
    pictures: { red: solid(160, 160, RED), green: solid(80, 80, GREEN), blue: solid(40, 40, BLUE) },
    looks: { red: { density: 4 }, green: { density: 4 } },
    copies: COPIES,
    doc,
    ...more,
  })
/** Draws for so many seconds of our own clock, at a pace that depends on how wide the canvas is. */
async function running(
  game: Game,
  test: (run: (seconds: number, ms: (part: number) => number, work?: number) => number[]) => void,
) {
  const real = performance.now
  let now = real.call(performance)
  performance.now = () => now
  const whole = game.canvas.width
  try {
    test((seconds, ms, ...given) => {
      const work = given.length > 0 ? given[0] : 2
      const parts: number[] = []
      for (const until = now + seconds * 1000; now < until; ) {
        game.picture.draw(game.world, 1, { highlight: false, work })
        const part = Math.round((game.canvas.width / whole) * 100) / 100
        if (part !== parts.at(-1)) parts.push(part)
        now += ms(part)
      }
      return parts
    })
  } finally {
    performance.now = real
  }
}
const slow = (part: number) => 120 * part * part
const looks = (what: string, shot: Shot) => {
  const k = shot.width / VIEW.width
  for (const [x, y, colour] of [
    [30, 30, RED],
    [58, 58, RED],
    [210, 110, GREEN],
    [105, 135, BLUE],
    [150, 60, BACK],
    [3, 3, BACK],
    [317, 177, BACK],
  ] as const)
    shows(shot, x * k, y * k, colour, what)
}

export const pace: Record<string, () => Promise<void>> = {
  'a slow game is drawn at three quarters and then at half, in the same place and size, and nothing is made again':
    async () => {
      const { doc, files } = await scene({}, { things: [words(12)], copies: [...COPIES, WORDS] })
      const game = await play(doc, files, SHOWN)
      const box = () => JSON.stringify(game.canvas.getBoundingClientRect())
      const before = { box: box(), view: game.picture.toView({ x: 480, y: 270 }), shot: game.draw() }
      looks('whole', before.shot)
      await running(game, (run) => {
        const uploads = counts.uploads
        is('parts', run(9, slow), [1, 0.75, 0.5])
        is('canvas', [game.canvas.width, game.canvas.height], [480, 270])
        is('textures given to the card', counts.uploads - uploads, 0)
        looks('half', read(game.canvas))
      })
      // Letters are drawn again when a size has been steady for 0.2 s, but this is not another size.
      const uploads = counts.uploads
      await new Promise((done) => setTimeout(done, 400))
      game.draw()
      is('still at half', game.canvas.width, 480)
      is('letters drawn again', counts.uploads - uploads, 0)
      is('its box on the page', box(), before.box)
      is('where a press is', game.picture.toView({ x: 480, y: 270 }), before.view)
    },
  'and whole again when there is room, exactly as before': async () => {
    const { doc, files } = await scene()
    const game = await play(doc, files, SHOWN)
    const before = game.draw()
    await running(game, (run) => {
      run(9, slow)
      is(
        'parts',
        run(60, () => 5),
        [0.5, 0.75, 1],
      )
      const after = game.draw()
      is('size', after.width, before.width)
      ok(
        'the same picture',
        after.data.every((n, i) => n === before.data[i]),
      )
    })
  },
  'a game that keeps up, one that is paused, and the pictures of a test are whole': async () => {
    const { doc, files } = await scene()
    const game = await play(doc, files, SHOWN)
    await running(game, (run) => {
      is(
        'quick',
        run(30, () => 16),
        [1],
      )
      is(
        'paused',
        run(30, () => 100, undefined),
        [1],
      )
    })
  },
  'letters stay ten pixels high, and those of the speech box count': async () => {
    for (const [size, shown, wanted] of [
      [12, SHOWN, 0.5],
      [6, SHOWN, 0.75],
      [4, SHOWN, 1],
      // Letters of 14 CSS pixels in the box. At half they would be 7.
      [40, { width: 320, height: 180 }, 0.75],
    ] as const) {
      const { doc, files } = await scene({}, { things: [words(size)], copies: [WORDS] })
      const game = await play(doc, files, shown)
      await running(game, (run) => is(`${size} at ${shown.width}`, run(20, slow).at(-1), wanted))
      game.end()
    }
  },
  'a pixel project keeps a device pixel for each of its own': async () => {
    const { doc, files } = await scene({ picture: 'pixel' })
    const game = await play(doc, files, { width: 400, height: 225 })
    await running(game, (run) => is('parts', run(20, slow), [1]))
    const large = await play(doc, files, SHOWN)
    await running(large, (run) => {
      is('parts', run(9, slow), [1, 0.75, 0.5])
      looks('pixels at half', read(large.canvas))
    })
  },
  'a pixel project stays on its canvas whatever size that takes': async () => {
    const { doc, files } = await scene({ picture: 'pixel' })
    const game = await play(doc, files, SHOWN)
    for (const width of [960, 720, 480, 400, 640, 960, 800, 320, 720]) {
      Object.assign(game.canvas.style, { width: `${width}px`, height: `${(width * 9) / 16}px` })
      await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))
      const shot = game.draw()
      is('width', shot.width, width)
      looks(`${width} wide`, shot)
    }
  },
  'a canvas of another size begins whole': async () => {
    const { doc, files } = await scene()
    const game = await play(doc, files, SHOWN)
    await running(game, (run) => is('before', run(9, slow).at(-1), 0.5))
    game.canvas.style.width = '1280px'
    game.canvas.style.height = '720px'
    await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))
    looks('after', game.draw())
    near('width', game.canvas.width, 1280, 0)
    // And with its own bound: letters of 14 CSS pixels would be 7 high at half.
    Object.assign(game.canvas.style, { width: '320px', height: '180px' })
    await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))
    game.draw()
    await running(game, (run) => is('small', run(20, slow).at(-1), 0.75))
  },
  'no pixel is chosen from more than four pages': async () => {
    const { doc, files } = await scene()
    await play(doc, files)
    const sprites = shaders.filter((source) => source.includes('vTextureId') && source.includes('uTextures['))
    ok('there is a shader for sprites', sprites.length > 0)
    for (const source of sprites) is('pages', /uTextures\[(\d+)\];/.exec(source)?.[1], '4')
  },
}
