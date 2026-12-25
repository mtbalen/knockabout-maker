// Pictures that come while the Stage or a game is open. Until its file is there, nothing may stand in for one: the checkerboard is
// for a file that is truly missing.
import type { ProjectDoc, Scene } from '@knockabout/model'
import type { AssetSource, SceneCanvas } from '../../../src/api.ts'
import { createSceneView } from '../../../src/presenter/render/index.ts'
import { layer } from './art.ts'
import { fourTiles, mapOf, setOf } from './pictures.ts'
import { type Room, room, solid } from './room.ts'
import {
  BLUE,
  bounds,
  count,
  GREEN,
  is,
  newCanvas,
  ok,
  play,
  RED,
  type Rgb,
  read,
  type Shot,
  shows,
  wait,
  worldOf,
} from './shot.ts'
import { counts } from './watch-gl.ts'

const PINK: Rgb = [255, 64, 192]
const open: (() => void)[] = []
export const closeArriving = () => {
  for (const end of open.splice(0)) end()
}
/** How long a file takes, in ms. */
const SLOW = [0, 150]

const noBoard = (shot: Shot, what: string) => is(`checkerboard, ${what}`, count(shot, PINK, 40), 0)

interface Desk {
  view: SceneCanvas
  /** Files by asset. Change it as an editor would, before the project. */
  files: Record<string, Blob>
  ready(): number
  shot(): Promise<Shot>
  /** Looks again and again for this long. Each time there must be no checkerboard, and `also` must hold. */
  watch(ms: number, what: string, also?: (shot: Shot) => void): Promise<void>
}
/** A Stage whose files take a while. */
async function desk({ doc, files: given }: Room, slow: number): Promise<Desk> {
  const files = { ...given }
  const canvas = newCanvas(320, 180)
  let ready = 0
  const view = createSceneView(canvas, {
    async get(id) {
      if (ready > 0) await wait(slow)
      const file = files[id]
      if (!file) throw new Error(`no file ${id}`)
      return file
    },
  })
  open.push(() => {
    view.destroy()
    canvas.remove()
  })
  view.on('assetsReady', () => ready++)
  view.resize(320, 180, 1)
  view.setCamera({ x: 160, y: 90, zoom: 1 })
  view.update(doc, doc.firstScene)
  const shot = async () => {
    view.setCamera({ x: 160, y: 90, zoom: 1 })
    await Promise.resolve()
    return read(canvas)
  }
  for (let i = 0; ready === 0; i++) {
    ok('ready at all', i < 500)
    await wait(10)
  }
  return {
    ...{ view, files, shot },
    ready: () => ready,
    async watch(ms, what, also) {
      for (const end = performance.now() + ms; performance.now() < end; await wait(8)) {
        const now = await shot()
        noBoard(now, what)
        also?.(now)
      }
    },
  }
}
const COPIES = {
  blue: { id: 'c_blue', x: 20, y: 20 },
  red: { id: 'c_red', x: 100, y: 60 },
  green: { id: 'c_green', x: 200, y: 60 },
}
type Name = keyof typeof COPIES
const COLOURS = { blue: BLUE, red: RED, green: GREEN }
const roomOf = (names: Name[], more = {}) =>
  room({
    pictures: Object.fromEntries(names.map((name) => [name, solid(40, 40, COLOURS[name])])),
    copies: names.map((name) => COPIES[name]),
    ...more,
  })
const inScene = (doc: ProjectDoc, change: Partial<Scene>): ProjectDoc => ({
  ...doc,
  scenes: [{ ...(doc.scenes[0] as Scene), ...change }],
})
/** Long enough for a slow file and for its page to be made. */
const LATER = 400

export const arriving = {
  'a Thing added while the Stage is open shows its picture': async () => {
    for (const slow of SLOW) {
      const [before, after] = [await roomOf(['blue']), await roomOf(['blue', 'red'])]
      const { view, files, shot, watch } = await desk(before, slow)
      Object.assign(files, after.files)
      view.update(after.doc, after.doc.firstScene)
      await watch(LATER, `${slow} ms`, (now) => shows(now, 40, 40, BLUE, 'the one that was there'))
      is(`the new one, ${slow} ms`, bounds(await shot(), RED), [100, 60, 140, 100])
    }
  },
  'a Thing that gets another picture shows it': async () => {
    for (const slow of SLOW) {
      const both = await roomOf(['blue', 'red'])
      const [blue, red] = both.doc.things
      const only = (look: typeof blue) =>
        inScene(
          { ...both.doc, things: [{ ...(blue as object), looks: look?.looks }] as ProjectDoc['things'] },
          { copies: both.doc.scenes[0]?.copies.slice(0, 1) ?? [] },
        )
      const start = only(blue)
      const { view, shot, watch } = await desk(
        { doc: { ...start, assets: start.assets.slice(0, 1) }, files: both.files },
        slow,
      )
      view.update(only(red), start.firstScene)
      await watch(LATER, `${slow} ms`)
      is(`the other, ${slow} ms`, bounds(await shot(), RED), [20, 20, 60, 60])
    }
  },
  'a picture drawn anew takes the place of the old, which stays until then': async () => {
    for (const slow of SLOW) {
      const [was, anew] = [
        await roomOf(['blue']),
        await roomOf(['blue'], { pictures: { blue: solid(40, 40, RED) } }),
      ]
      const { view, files, watch } = await desk(was, slow)
      Object.assign(files, anew.files)
      const assets = was.doc.assets.map((asset) => ({ ...asset, file: `assets/${'9'.repeat(64)}.png` }))
      let seen = 0
      const next = { ...was.doc, assets }
      view.update(next, next.firstScene)
      await watch(LATER, `${slow} ms`, (now) => {
        const [old, fresh] = [count(now, BLUE), count(now, RED)]
        ok(`${slow} ms: one or the other, not ${old} and ${fresh}`, (old === 1600) !== (fresh === 1600))
        ok('never back', seen === 0 || fresh === 1600)
        if (fresh === 1600) seen++
      })
      ok(`the new one, ${slow} ms`, seen > 0)
    }
  },
  'one drawn anew at another size is not cut out of the old file': async () => {
    const [was, anew] = [
      await roomOf(['blue']),
      await roomOf(['blue'], { pictures: { blue: solid(20, 20, RED) } }),
    ]
    const { view, files, shot, watch } = await desk(was, 150)
    Object.assign(files, anew.files)
    const assets = anew.doc.assets.map((asset) => ({ ...asset, file: `assets/${'9'.repeat(64)}.png` }))
    view.update({ ...anew.doc, assets }, anew.doc.firstScene)
    await watch(LATER, 'smaller', (now) => {
      const old = count(now, BLUE)
      ok(`all of the old one or none, not ${old}`, old === 0 || old === 1600)
    })
    is('the new one', bounds(await shot(), RED), [20, 20, 40, 40])
  },
  'deleting, undoing and redoing in quick turns ends with the picture': async () => {
    for (const slow of SLOW) {
      const [without, whole] = [await roomOf(['blue']), await roomOf(['blue', 'red'])]
      const { view, shot, watch } = await desk(whole, slow)
      for (const pause of [0, 30, 200]) {
        for (const { doc } of [without, whole, without, whole]) {
          view.update(doc, doc.firstScene)
          await watch(pause, `${slow} ms, one each ${pause} ms`)
        }
        await watch(LATER, `${slow} ms, after one each ${pause} ms`)
        is(`${slow} ms, one each ${pause} ms`, count(await shot(), RED), 1600)
      }
    }
  },
  'an edit of something else while a file is read holds nothing up': async () => {
    const [before, after] = [await roomOf(['blue']), await roomOf(['blue', 'red'])]
    const { view, files, shot, watch, ready } = await desk(before, 100)
    Object.assign(files, after.files)
    view.update(after.doc, after.doc.firstScene)
    const told = ready()
    await wait(30)
    const copies = after.doc.scenes[0]?.copies.map((copy) => ({ ...copy, y: copy.y + 30 })) ?? []
    const moved = inScene(after.doc, { copies })
    view.update(moved, moved.firstScene)
    await watch(LATER, 'after both')
    is('both', bounds(await shot(), RED), [100, 90, 140, 130])
    is('said once', ready() - told, 1)
  },
  'another scene with a picture that is still read': async () => {
    for (const slow of SLOW) {
      const [one, two] = [await roomOf(['blue']), await roomOf(['blue', 'green'])]
      const second = {
        ...(two.doc.scenes[0] as Scene),
        id: 's_two',
        layers: [layer('l_two')],
        copies:
          two.doc.scenes[0]?.copies.map((copy) => ({ ...copy, id: `${copy.id}_2`, layer: 'l_two' })) ?? [],
      }
      const doc = { ...two.doc, scenes: [one.doc.scenes[0] as Scene, second] }
      const { view, files, shot, watch } = await desk(one, slow)
      Object.assign(files, two.files)
      view.update(doc, 's_two')
      await watch(LATER, `${slow} ms`)
      const now = await shot()
      is(`${slow} ms`, [count(now, BLUE), count(now, GREEN)], [1600, 1600])
    }
  },
  'tiles whose picture is still read': async () => {
    for (const slow of SLOW) {
      const set = { set: fourTiles(16) }
      const more = { scene: { view: { kind: 'flat', tile: { width: 16, height: 16 } } } } as const
      const before = await room({ ...more, layers: [layer('l_main')] })
      const after = await room({
        ...more,
        ...{ pictures: set, layers: [mapOf(() => 1)], doc: { tilesets: [setOf()] } },
      })
      const { view, files, shot, watch } = await desk(before, slow)
      Object.assign(files, after.files)
      view.update(after.doc, after.doc.firstScene)
      await watch(LATER, `${slow} ms`)
      shows(await shot(), 100, 100, RED, `${slow} ms`)
    }
  },
  'one that is truly missing is a checkerboard, until its file is there': async () => {
    const [before, after] = [await roomOf(['blue']), await roomOf(['blue', 'red'])]
    const { view, files, shot } = await desk(before, 0)
    view.update(after.doc, after.doc.firstScene)
    await wait(LATER)
    ok('a checkerboard', count(await shot(), PINK, 10) > 700)
    Object.assign(files, after.files)
    // Any change to the pictures reads what is missing again.
    const next = { ...after.doc, assets: [...after.doc.assets] }
    view.update(next, next.firstScene)
    await wait(LATER)
    is('its picture', bounds(await shot(), RED), [100, 60, 140, 100])
  },
  'one that comes while juice plays': async () => {
    const [before, after] = [await roomOf(['blue']), await roomOf(['blue', 'red'])]
    const { view, files, shot, watch } = await desk(before, 150)
    Object.assign(files, after.files)
    view.playJuice({ preset: 'explosion', strength: 3 }, 'c_blue')
    view.update(after.doc, after.doc.firstScene)
    view.playJuice({ preset: 'explosion', strength: 3 }, 'c_red')
    await watch(LATER, 'with juice')
    await wait(1500)
    is('the new one', bounds(await shot(), RED), [100, 60, 140, 100])
  },
  'a picture sent once is not sent again for one that comes': async () => {
    const [before, after] = [await roomOf(['blue']), await roomOf(['blue', 'red'])]
    const { view, files, watch } = await desk(before, 100)
    Object.assign(files, after.files)
    const { uploads } = counts
    view.update(after.doc, after.doc.firstScene)
    await watch(LATER, 'the new one')
    is('pages made', counts.uploads - uploads, 1)
  },
  'a game that is started again with more pictures': async () => {
    for (const slow of SLOW) {
      const [before, after] = [await roomOf(['blue']), await roomOf(['blue', 'red'])]
      const game = await play(before.doc, before.files)
      game.draw()
      const source: AssetSource = {
        async get(id) {
          await wait(slow)
          return after.files[id] as Blob
        },
      }
      let over = false
      const loaded = game.picture.load(after.doc, source).then(() => {
        over = true
      })
      game.world = worldOf(after.doc)
      for (; !over; await wait(5)) noBoard(game.draw(), `${slow} ms`)
      await loaded
      const now = game.draw()
      is(`${slow} ms`, [count(now, BLUE), count(now, RED)], [1600, 1600])
      game.end()
    }
  },
}
