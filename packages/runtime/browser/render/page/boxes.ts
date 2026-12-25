// The speech box, in Play and for the editor.
import { drawSpeech } from '../../../src/presenter/render/index.ts'
import { room, solid } from './room.ts'
import {
  bounds,
  count,
  type Game,
  GREEN,
  is,
  near,
  ok,
  play,
  RED,
  type Rgb,
  read,
  type Shot,
  WHITE,
} from './shot.ts'

const BOX: Rgb = [0x14, 0x23, 0x1e]
const say = (game: Game, text: string, choices: string[] = [], box = 1) => {
  game.world.speech.open = {
    ...{ box, speaker: 1, thing: 't_red', text, name: '', waits: true },
    choices: choices.length === 0 ? [] : [...choices, '', '', ''].slice(0, 4),
  }
}
const talk = async (width = 480, height = 270, doc = {}, viewSize = { width: 480, height: 270 }) => {
  const made = await room({
    pictures: { red: solid(20, 20, RED), green: solid(400, 400, GREEN) },
    copies: [{ id: 'c_green', x: 0, y: 0 }],
    doc: { viewSize, ...doc },
  })
  const game = await play(made.doc, made.files, { width, height })
  game.draw()
  return game
}
const wait = (ms: number) => new Promise((done) => setTimeout(done, ms))
const LONG = 'Once upon a time there was a snail who wanted to see the sea. '

export const speech = {
  'the box has the sizes of the specification': async () => {
    const game = await talk()
    say(game, 'Hello.', ['Yes', 'No', 'Perhaps', 'Never'])
    game.draw()
    await wait(100)
    const shot = game.draw()
    // Margin 8; padding 8, portrait 48, four rows of 24 CSS pixels, padding 8.
    is('the box', bounds(shot, BOX, 0), [8, 270 - 8 - 160, 472, 262])
    is('the portrait', bounds(shot, RED, 10), [16, 110, 64, 158])
    ok('there are words', count(shot, WHITE, 60) > 100)
    say(game, 'Hello.', [], 2)
    is('a plain line is lower', bounds(game.draw(), BOX, 0)?.[1], 270 - 8 - 64)
    game.world.speech.open = null
    is('closed', bounds(game.draw(), BOX, 0), null)
  },
  'a key is drawn as a cap in what is said and in an answer, and long words with one still fit': async () => {
    const controls = [
      { id: 'i_go', name: 'Go', player: 1, role: 'action1', keys: ['Space'], gamepad: ['south'] },
    ]
    const game = await talk(480, 270, { controls })
    const ink = (text: string, choices: string[]) => {
      say(game, text, choices)
      // Thin lines are not quite white.
      return count(game.draw(), WHITE, 170)
    }
    const plain = ink('Press Space now.', ['Space', 'No'])
    const inWords = ink('Press {key:i_go} now.', ['Space', 'No'])
    ok('in what is said', inWords > plain + 40)
    ok('in an answer', ink('Press {key:i_go} now.', ['{key:i_go}', 'No']) > inWords + 15)
    say(game, 'Press {key:i_go} to jump. '.repeat(12))
    is('the box stays inside', bounds(game.draw(), BOX, 0)?.[2], 472)
  },
  'the chosen answer has an outline, which follows the choice': async () => {
    const game = await talk()
    say(game, 'Hello.', ['Yes', 'No'])
    const gold: Rgb = [0xff, 0xc2, 0x3d]
    const first = bounds(game.draw(), gold, 30) as [number, number, number, number]
    game.world.speech.highlight = 2
    const second = bounds(game.draw(), gold, 30) as [number, number, number, number]
    near('one row down', second[1] - first[1], 24, 1)
    near('as tall as a row', first[3] - first[1], 24, 3)
  },
  'the box keeps clear of the controls on the screen, and goes back when they go': async () => {
    const game = await talk(900, 270)
    say(game, LONG.repeat(2), ['Yes', 'No'])
    // CSS pixels of the canvas; the view begins at 210.
    const covered = [
      { x0: 180, y0: 150, x1: 280, y1: 250 },
      { x0: 640, y0: 180, x1: 700, y1: 250 },
    ]
    const show = (more: object) => {
      game.picture.draw(game.world, 1, { highlight: false, ...more })
      return read(game.canvas)
    }
    const [plain, clear] = [show({}), show({ covered })].map((shot) => bounds(shot, BOX, 0) ?? [])
    is('without them', [plain?.[0], plain?.[2]], [218, 682])
    near('its left side', clear?.[0] ?? 0, 286, 1)
    near('its right side', clear?.[2] ?? 0, 634, 1)
    is('nothing is said beside it', game.picture.speechAt({ x: 270, y: 200 }), null)
    ok('it can be pressed', game.picture.speechAt({ x: 460, y: 245 }) !== null)
    is('and back', bounds(show({ covered: [] }), BOX, 0), plain)
  },
  'an answer is pressed exactly where it is drawn, in the bars too': async () => {
    for (const [width, height] of [
      [480, 270],
      [240, 300],
    ] as const) {
      const game = await talk(width, height)
      const gold: Rgb = [0xff, 0xc2, 0x3d]
      const size = `${width} x ${height}`
      const at = (x: number, y: number) => game.picture.speechAt({ x, y })
      say(game, LONG.repeat(2), ['One', '', 'Three', 'Four'], 7)
      for (const choice of [1, 3, 4] as const) {
        game.world.speech.highlight = choice
        const [x0, y0, x1, y1] = bounds(game.draw(), gold, 30) as [number, number, number, number]
        for (const [x, y] of [
          [x0 + 2, y0 + 2],
          [x1 - 2, y1 - 2],
        ] as const)
          is(`${size}: choice ${choice}`, at(x, y), { box: 7, reply: choice })
      }
      const [x0, y0, x1, y1] = bounds(game.draw(), BOX, 0) as [number, number, number, number]
      is(`${size}: the words are no choice`, at(x1 - 2, y0 + 2), null)
      is(`${size}: outside`, at(x0 - 2, y1 - 2), null)
      // What counts is what was drawn, not what the world holds by now.
      say(game, 'Hello.', [], 8)
      is(`${size}: not drawn yet`, at(x1 - 2, y0 + 2), null)
      const line = bounds(game.draw(), BOX, 0) as [number, number, number, number]
      is(`${size}: a plain line`, at(line[0] + 2, line[1] + 2), { box: 8, reply: 'continue' })
      is(`${size}: above it`, at(line[0] + 2, line[1] - 3), null)
      game.world.speech.open = null
      game.draw()
      is(`${size}: closed`, at(line[0] + 2, line[1] + 2), null)
      game.end()
    }
  },
  'an answer left out leaves no gap': async () => {
    const game = await talk()
    say(game, 'Hello.', ['Yes', '', 'Perhaps'])
    is('two rows', bounds(game.draw(), BOX, 0)?.[1], 270 - 8 - (16 + 48 + 48))
  },
  'rows are 44 CSS pixels after a touch': async () => {
    const game = await talk(960, 540)
    say(game, 'Hello.', ['Yes', 'No'])
    const before = bounds(game.draw(), BOX, 0)?.[1]
    is('by mouse or key', before, 540 - 16 - (32 + 96 + 80))
    game.canvas.dispatchEvent(new PointerEvent('pointerdown', { pointerType: 'touch' }))
    is('by touch', bounds(game.draw(), BOX, 0)?.[1], 540 - 16 - (32 + 96 + 88))
  },
  'on a small canvas words keep 14 CSS pixels, and too many spread to two columns and the bars': async () => {
    const game = await talk(240, 300)
    say(game, LONG.repeat(2), ['One', 'Two', 'Three', 'Four'])
    const shot = game.draw()
    const [x0, y0, x1, y1] = bounds(shot, BOX, 0) as [number, number, number, number]
    is('from side to side', [x0, x1], [4, 236])
    // The view is 135 high, in the middle of 300. The box may use the bars below and above.
    ok(`into the bars: ${y0} to ${y1}`, y1 > 218 && y1 <= 300 && y0 >= 0)
  },
  'the box is not shaken, and lies over fixed layers and bars': async () => {
    const game = await talk(600, 270, { barColour: '#ffffff' })
    say(game, 'Hello.')
    const before = bounds(game.draw(), BOX, 0)
    game.step(1, (world) => {
      world.cues = [{ kind: 'shake', strength: 12, seconds: 0.5 }]
    })
    for (let i = 0; i < 5; i++) game.step()
    is('in place', bounds(game.draw(), BOX, 0), before)
  },
  'words in the box are as sharp as the canvas, in a pixel project too': async () => {
    const shades = async (k: number) => {
      const game = await talk(480 * k, 270 * k, { picture: 'pixel' })
      say(game, 'WWWWWWWWWW')
      const shot = game.draw()
      // Rows of a letter differ from pixel to pixel if it is drawn at the resolution of the canvas.
      let differs = 0
      for (let y = 200 * k; y < 262 * k - 1; y += 2)
        for (let x = 70 * k; x < 300 * k; x++)
          if (String(shot.at(x, y)) !== String(shot.at(x, y + 1))) differs++
      game.end()
      return differs
    }
    ok('finer than one pixel of the view', (await shades(3)) > 200)
  },
  'the editor gets the same box as a picture, and is told where the words stop fitting': async () => {
    const content = {
      ...{
        box: 1,
        thing: 't_red',
        speaker: 'Red',
        text: 'Hello.',
        choices: ['Yes', 'No', '', ''],
        highlight: 1,
      },
    }
    const show = ({ picture }: { picture: ImageBitmap }): Shot => {
      const canvas = document.createElement('canvas')
      Object.assign(canvas, { width: picture.width, height: picture.height })
      const pen = canvas.getContext('2d') as CanvasRenderingContext2D
      pen.fillStyle = '#00c800'
      pen.fillRect(0, 0, picture.width, picture.height)
      pen.drawImage(picture, 0, 0)
      return read(canvas)
    }
    const short = await drawSpeech(content, { width: 480, height: 270 })
    is('it fits', short.stopsAt, null)
    const k = short.picture.width / 480
    is(
      'the box',
      bounds(show(short), BOX, 0)?.map((n) => Math.round(n / k)),
      [8, 270 - 8 - 104, 472, 262],
    )
    const text = LONG.repeat(30)
    const long = await drawSpeech({ ...content, text }, { width: 480, height: 270 })
    ok(`stops at ${long.stopsAt}`, long.stopsAt !== null && long.stopsAt > 300 && long.stopsAt < text.length)
    is('at the start of a word', text[(long.stopsAt as number) - 1], ' ')
    const inside = bounds(show(long), BOX, 0) as [number, number, number, number]
    ok('and is still inside the view', inside[1] >= 7 * k && inside[3] <= 263 * k)
  },
}
