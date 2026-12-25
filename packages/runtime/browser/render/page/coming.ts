// Scenes that can come next are made ready while the one before them plays.
import type { ProjectDoc, Scene, Thing } from '@knockabout/model'
import { imageAsset, layer, lookOf, picture, project, sourceOf, thing } from './art.ts'
import {
  BACK,
  BLUE,
  css,
  far,
  GREEN,
  is,
  near,
  ok,
  play,
  RED,
  type Rgb,
  shows,
  WHITE,
  wait,
  worldOf,
} from './shot.ts'
import { counts, pageSizes, pagesMB, textures } from './watch-gl.ts'

type Game = Awaited<ReturnType<typeof play>>
/**
 * Scenes s_0, s_1 and so on. Each shows its own colour, in pictures of 900 × 900, and has rules that go to others. With `also`, the
 * pictures of an earlier scene are behind its own.
 */
async function tour(
  scenes: { colour: Rgb; to?: number[]; pictures?: number; also?: number }[],
): Promise<{ doc: ProjectDoc; files: Record<string, Blob> }> {
  const files: Record<string, Blob> = {}
  const things: Thing[] = []
  const all: Scene[] = []
  for (const [n, { colour, to = [], pictures = 1, also }] of scenes.entries()) {
    const names = Array.from({ length: pictures }, (_, i) => `${n}x${i}`)
    for (const name of names) {
      files[`a_${name}`] = await picture(900, 900, (pen) => {
        pen.fillStyle = css(colour)
        pen.fillRect(0, 0, 900, 900)
      })
      things.push(thing(`t_${name}`, [lookOf(`k_${name}`, `a_${name}`, 900, 900, 4)]))
    }
    const act = (id: number) => ({ id: `x_${id}`, act: 'scene.go', with: { scene: `s_${id}` } })
    all.push({
      ...(project({}, {}).scenes[0] as Scene),
      ...{ id: `s_${n}`, width: 960, height: 540, background: css(BACK), cameraStart: { x: 160, y: 90 } },
      layers: [layer(`l_${n}`)],
      copies: [
        ...(all[also ?? -1]?.copies.map((copy) => ({ ...copy, id: `${copy.id}_${n}`, layer: `l_${n}` })) ??
          []),
        // Only the first is in view. The rest need their pages all the same, but a computer without a graphics card would draw them
        // all over each other in every picture, for a second each time.
        ...names.map((name, i) => ({
          ...{ id: `c_${name}`, thing: `t_${name}`, layer: `l_${n}` },
          ...{ x: i === 0 ? 160 : 800, y: 90 },
        })),
      ],
      // Never true, so that the test alone decides.
      rules: {
        items: [
          {
            kind: 'rule',
            id: `r_${n}`,
            when: [{ id: 'x_when', test: 'time.is', with: { seconds: 9999 } }],
            do: to.map(act),
          },
        ],
      },
    } as Scene)
  }
  const assets = Object.keys(files).map((id) => imageAsset(id, 900, 900))
  return {
    files,
    doc: {
      ...project({ assets, things, viewSize: { width: 320, height: 180 } }, {}),
      scenes: all,
      firstScene: 's_0',
    },
  }
}
/** At four device pixels a unit, so that pictures keep their size. */
const open = (made: Awaited<ReturnType<typeof tour>>) =>
  play(made.doc, made.files, { width: 1280, height: 720 })
/** Plays on for as long as a player might look at a scene. */
const stay = async (game: Game, ms: number) => {
  for (const end = performance.now() + ms; performance.now() < end; ) {
    game.step()
    // Not read back: only what is made matters here, and reading takes a slow computer long.
    game.picture.draw(game.world, 1, { highlight: true })
    await wait(4)
    ok(`${pagesMB()} MB`, pagesMB() <= 128.01)
  }
}
/** Plays on until something is so. What is made ahead comes a little with each picture, and a slow computer draws few in a second. */
const until = async (game: Game, what: string, so: () => boolean) => {
  for (const end = performance.now() + 30_000; !so(); ) {
    ok(`${what}: not in 30 s. ${smoothPages()} pages, ${pagesMB()} MB`, performance.now() < end)
    await stay(game, 1)
  }
}
const untilShown = (game: Game, colour: Rgb, what = '') =>
  until(game, `${what} ${css(colour)}`, () => far(game.draw().at(640, 360), colour) <= 3)
/** Until this many pictures have changed nothing on the graphics card. */
const untilQuiet = async (game: Game) => {
  for (let still = 0, before = counts.uploads; still < 40; still++) {
    await stay(game, 1)
    if (counts.uploads !== before) still = 0
    before = counts.uploads
  }
}
const go = (game: Game, to: number) => {
  Object.assign(game.world, { request: { kind: 'go', scene: `s_${to}` } })
  game.step()
  is('scene', game.world.scene, `s_${to}`)
}
/** The picture that comes one turn after a change, before any file could be decoded. */
const soonAfter = async (game: Game) => {
  game.draw()
  await Promise.resolve()
  await Promise.resolve()
  return game.draw()
}
const smoothPages = () => pageSizes().length

/** Scene 0 with a second Look on its Thing, which a rule shows if `shown`. */
async function twoLooks(shown: boolean) {
  const made = await tour([{ colour: RED }])
  made.files.a_more = await picture(900, 900, (pen) => {
    pen.fillStyle = css(GREEN)
    pen.fillRect(0, 0, 900, 900)
  })
  made.doc.assets.push(imageAsset('a_more', 900, 900))
  made.doc.things[0]?.looks.push(lookOf('k_more', 'a_more', 900, 900, 4))
  const act = {
    id: 'x_show',
    act: 'look.show',
    with: { look: 'k_more', who: { ref: 't_0x0' }, start: 'unlessShown' },
  }
  const [item] = made.doc.scenes[0]?.rules.items ?? []
  if (shown && item?.kind === 'rule') item.do.push(act as never)
  return made
}

export const coming = {
  'a Look takes room only where a Copy can have it, and is then there at once': async () => {
    const plain = await open(await tour([{ colour: RED }]))
    plain.draw()
    const one = pagesMB()
    const [without, withIt] = [await open(await twoLooks(false)), await open(await twoLooks(true))]
    without.draw()
    withIt.draw()
    // The pages of all three are counted together: one, one and two pictures.
    near('in pictures', pagesMB() / one, 4, 0.2)
    Object.assign(withIt.copy('c_0x0'), { look: 'k_more' })
    withIt.step()
    shows(withIt.draw(), 640, 360, GREEN)
  },
  'a Look that nobody could expect still comes, and the rest stays': async () => {
    const game = await open(await twoLooks(false))
    shows(game.draw(), 640, 360, RED)
    Object.assign(game.copy('c_0x0'), { look: 'k_more' })
    game.step()
    await untilShown(game, GREEN)
    await untilQuiet(game)
    counts.uploads = 0
    await stay(game, 200)
    is('uploads', counts.uploads, 0)
  },
  'a scene that rules can go to is there at once, and nothing is made twice': async () => {
    const game = await open(
      await tour([
        { colour: RED, to: [1] },
        { colour: GREEN, to: [0] },
      ]),
    )
    await until(game, 'made ahead', () => smoothPages() === 2)
    for (const [to, colour] of [
      [1, GREEN],
      [0, RED],
      [1, GREEN],
    ] as const) {
      counts.uploads = 0
      go(game, to)
      shows(await soonAfter(game), 640, 360, colour, `scene ${to}`)
      await stay(game, 300)
      is('uploads', counts.uploads, 0)
      is('pages', smoothPages(), 2)
    }
  },
  'pages of a scene that can no longer come go': async () => {
    const game = await open(await tour([{ colour: RED, to: [1, 2] }, { colour: GREEN }, { colour: BLUE }]))
    await until(game, 'made ahead', () => smoothPages() === 3)
    go(game, 2)
    shows(await soonAfter(game), 640, 360, BLUE)
    is('pages', smoothPages(), 1)
  },
  'a scene that comes without warning still comes': async () => {
    const game = await open(await tour([{ colour: RED, to: [1] }, { colour: GREEN }, { colour: BLUE }]))
    // At once, before anything was done ahead.
    go(game, 1)
    await untilShown(game, GREEN)
    // No rule of scene 1 goes there.
    go(game, 2)
    await untilShown(game, BLUE)
    is('pages', smoothPages(), 1)
  },
  ...Object.fromEntries(
    [205, 230, 260, 300, 350].map((ms) => [
      `one that comes after ${ms} ms, while it is being made ready, is whole`,
      async () => {
        const game = await open(
          await tour([
            { colour: RED, to: [1] },
            { colour: GREEN, pictures: 12 },
          ]),
        )
        await stay(game, ms)
        go(game, 1)
        await untilShown(game, GREEN)
        await untilQuiet(game)
        // Twelve pictures of 900 fill three pages, however far it had come.
        ok(`${smoothPages()} pages`, smoothPages() <= 4)
      },
    ]),
  ),
  'what is made ahead stops where memory ends, and gives way': async () => {
    // Four pages each. Six are allowed.
    const made = await tour([
      { colour: RED, to: [1], pictures: 16 },
      { colour: GREEN, pictures: 16 },
    ])
    const game = await open(made)
    const alone = pagesMB()
    await until(game, 'something ahead', () => pagesMB() > alone)
    await untilQuiet(game)
    ok(`${pagesMB()} MB with what is ahead, ${alone} without`, pagesMB() > alone * 1.2)
    go(game, 1)
    await untilShown(game, GREEN)
    await untilQuiet(game)
    near('MB, at full size', pagesMB(), alone, alone * 0.1)
  },
  'what gives way is what was made ahead, not what the new scene shares with the old': async () => {
    // Three pages, two more, and three. The last three are made ahead first, which fills all six.
    const game = await open(
      await tour([
        { colour: RED, to: [2, 1], pictures: 12 },
        { colour: GREEN, to: [2], pictures: 8, also: 0 },
        { colour: BLUE, pictures: 12 },
      ]),
    )
    await until(game, 'made ahead', () => smoothPages() === 6)
    await untilQuiet(game)
    counts.uploads = 0
    go(game, 1)
    await untilShown(game, GREEN)
    await untilQuiet(game)
    // Its own two, and one ahead in the room that is left.
    ok(`${counts.uploads} pages made`, counts.uploads <= 3)
  },
  'a picture that was missing shows as soon as it is made ahead': async () => {
    const game = await open(await tour([{ colour: RED, to: [1] }, { colour: GREEN }]))
    // A Thing that this scene and its rules know nothing of.
    Object.assign(game.copy('c_0x0'), { thing: 't_1x0', look: 'k_1x0' })
    game.step()
    ok('missing at first', far(game.draw().at(640, 360), GREEN) > 3)
    await until(game, 'made ahead', () => smoothPages() === 2)
    await untilShown(game, GREEN, 'here')
    go(game, 1)
    shows(await soonAfter(game), 640, 360, GREEN, 'in its own scene')
  },
  'a file of the next scene that was missing, and comes with a new load': async () => {
    const { doc, files } = await tour([{ colour: RED, to: [1] }, { colour: GREEN }])
    const { a_1x0: _late, ...some } = files
    const game = await open({ doc, files: some })
    // What stands for it is made ahead too.
    await until(game, 'made ahead', () => smoothPages() === 2)
    await game.picture.load(doc, sourceOf(files))
    await untilQuiet(game)
    go(game, 1)
    shows(await soonAfter(game), 640, 360, GREEN)
  },
  'files decoded ahead are not decoded again when their scene comes early': async () => {
    const made = await tour([
      { colour: RED, to: [1] },
      { colour: GREEN, pictures: 8 },
    ])
    const real = window.createImageBitmap
    let decoded = 0
    window.createImageBitmap = ((...args: Parameters<typeof real>) => {
      decoded++
      return real(...args)
    }) as typeof real
    try {
      const game = await open(made)
      await until(game, 'decoding ahead', () => decoded === 9)
      is('pages so far', smoothPages(), 1)
      go(game, 1)
      await untilShown(game, GREEN)
      await untilQuiet(game)
      is('files decoded', decoded, 9)
    } finally {
      window.createImageBitmap = real
    }
  },
  'a file decoded ahead is not used once another has taken its place': async () => {
    const [was, anew] = [
      await tour([
        { colour: RED, to: [1] },
        { colour: WHITE, pictures: 8 },
      ]),
      await tour([{ colour: RED }, { colour: GREEN, pictures: 8 }]),
    ]
    const real = window.createImageBitmap
    let decoded = 0
    window.createImageBitmap = ((...args: Parameters<typeof real>) => {
      decoded++
      return real(...args)
    }) as typeof real
    try {
      const game = await open(was)
      await until(game, 'decoding ahead', () => decoded === 9)
      is('pages so far', smoothPages(), 1)
      // The first scene now shows a picture that was the second's, and it was drawn anew.
      const [first, second] = anew.doc.scenes as [Scene, Scene]
      const copies = second.copies.slice(0, 1).map((copy) => ({ ...copy, id: 'c_new', layer: 'l_0' }))
      const doc = {
        ...anew.doc,
        assets: anew.doc.assets.map((asset) => ({ ...asset, file: asset.file.replace(/0\.png/, '9.png') })),
        scenes: [{ ...first, copies }, second],
      }
      await game.picture.load(doc, sourceOf(anew.files))
      game.world = worldOf(doc)
      shows(game.draw(), 640, 360, GREEN)
    } finally {
      window.createImageBitmap = real
    }
  },
  'files decoded ahead are let go when the game ends first': async () => {
    const made = await tour([
      { colour: RED, to: [1] },
      { colour: GREEN, pictures: 8 },
    ])
    const real = window.createImageBitmap
    const all: Promise<ImageBitmap>[] = []
    window.createImageBitmap = ((...args: Parameters<typeof real>) => {
      const bitmap = real(...args)
      all.push(bitmap)
      return bitmap
    }) as typeof real
    try {
      const game = await open(made)
      await until(game, 'decoding ahead', () => all.length === 9)
      game.end()
      const bitmaps = await Promise.all(all)
      await wait(50)
      // One that is closed has no size.
      is('still held', bitmaps.filter(({ width }) => width > 0).length, 0)
    } finally {
      window.createImageBitmap = real
    }
  },
  'a new size makes what is ahead again, once': async () => {
    const game = await open(await tour([{ colour: RED, to: [1] }, { colour: GREEN }]))
    // Half the size: pictures stay as they are.
    Object.assign(game.canvas.style, { width: '320px', height: '180px' })
    await stay(game, 300)
    await until(game, 'made ahead', () => smoothPages() === 2)
    go(game, 1)
    shows(await soonAfter(game), 160, 90, GREEN)
  },
  'nothing stays behind when it ends, wherever it was': async () => {
    const made = await tour([
      { colour: RED, to: [1] },
      { colour: WHITE, pictures: 12 },
    ])
    const before = textures.size
    for (const ms of [210, 240, 280, 340, 800]) {
      const game = await open(made)
      await stay(game, ms)
      game.end()
      counts.uploads = 0
      await wait(60)
      is(`textures after ${ms} ms`, textures.size, before)
      is('uploads', counts.uploads, 0)
    }
  },
}
