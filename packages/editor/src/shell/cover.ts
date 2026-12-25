// Small pictures of scenes, as the game shows them at the start: of the first one for the card on Home, and of each for
// the sheet of scenes. Drawn while nobody is busy, on one canvas that is let go of at once.
import type { Asset, ProjectDoc, SceneId } from '@knockabout/model'
import { createSceneView } from '@knockabout/runtime'
import { toGround, toScreen } from '@knockabout/runtime/view'
import { asItStarts, viewStart } from '../stage/view-start.ts'
import { pngOf } from './ui/png.ts'

const WIDTH = 480
/** Pictures that do not come must not hold on to a canvas. */
const LONGEST = 5000
type Png = Uint8Array<ArrayBuffer>

/** One after the other. `each` is given every picture as soon as it is there, and says whether to go on. */
export async function drawScenes(
  project: ProjectDoc,
  scenes: readonly SceneId[],
  read: (asset: Asset) => Promise<Blob | null>,
  each: (scene: SceneId, picture: Png) => boolean,
): Promise<void> {
  const { width, height } = project.viewSize
  const canvas = document.createElement('canvas')
  const view = createSceneView(canvas, {
    async get(id) {
      const asset = project.assets.find((one) => one.id === id)
      const file = asset && (await read(asset))
      if (!file) throw new Error(`${asset?.name ?? id} is missing.`)
      return file
    },
  })
  let ready = () => {}
  view.on('assetsReady', () => ready())
  view.resize(WIDTH, Math.round((WIDTH * height) / width), 1)
  try {
    for (const id of scenes) {
      const scene = project.scenes.find((one) => one.id === id)
      if (!scene) continue
      let timer: ReturnType<typeof setTimeout> | undefined
      const picture = await new Promise<Png | null>((done) => {
        timer = setTimeout(() => done(null), LONGEST)
        // Straight after the drawing: later, the browser may have cleared the canvas.
        ready = () => done(pngOf(canvas))
        const middle = toGround(scene.view, toScreen(scene.view, viewStart(project, scene), 0), 0)
        view.setCamera({ x: middle.x, y: middle.y, zoom: WIDTH / width })
        view.update(asItStarts(project, scene), id)
      })
      clearTimeout(timer)
      if (!picture || !each(id, picture)) return
    }
  } finally {
    view.destroy()
  }
}
export async function drawCover(
  project: ProjectDoc,
  read: (asset: Asset) => Promise<Blob | null>,
): Promise<Png | null> {
  let made: Png | null = null
  await drawScenes(project, [project.firstScene], read, (_, picture) => {
    made = picture
    return false
  })
  return made
}

/** After the last change, and between two pictures: drawing must not get in the way of a maker at work. */
const QUIET = 3000
const BETWEEN = 60_000
/** Closing waits this long for a new picture, and then goes on without. */
const PATIENCE = 500

export interface Cover {
  /** Draws a new picture if the game has changed since the last one. Never fails: the old picture is good enough. */
  refresh(): Promise<void>
  /** The same, for when the maker is leaving. */
  finish(): Promise<void>
  /** Not while a game is playing. */
  rest(resting: boolean): void
  dispose(): void
}
export function createCover(from: {
  project(): ProjectDoc
  subscribe(changed: () => void): () => void
  draw(project: ProjectDoc): Promise<Png | null>
  keep(picture: Png): Promise<void>
  /** The picture that is kept is now an old one. Said once, until there is a new one. */
  outdated(): void
  /** Null: the card has no picture yet, or an old one. */
  drawn: ProjectDoc | null
}): Cover {
  let { drawn } = from
  let seen = from.project()
  let last = Number.NEGATIVE_INFINITY
  let resting = false
  let timer: ReturnType<typeof setTimeout> | undefined
  let work: Promise<void> | null = null

  const once = async () => {
    const project = from.project()
    if (project === drawn) return
    last = Date.now()
    try {
      const picture = await from.draw(project)
      if (picture) await from.keep(picture)
    } catch (fault) {
      console.warn('The picture for Home could not be drawn.', fault)
    }
    // Also after a failure: the same game would fail again.
    drawn = project
    // Changed meanwhile.
    if (from.project() !== project) from.outdated()
  }
  const refresh = () => {
    work ??= once().finally(() => {
      work = null
    })
    return work
  }
  const plan = () => {
    clearTimeout(timer)
    if (resting || from.project() === drawn) return
    timer = setTimeout(() => void refresh().then(plan), Math.max(QUIET, last + BETWEEN - Date.now()))
  }
  const stop = from.subscribe(() => {
    if (from.project() === seen) return
    if (seen === drawn) from.outdated()
    seen = from.project()
    plan()
  })
  plan()
  return {
    refresh,
    async finish() {
      clearTimeout(timer)
      const enough = new Promise<void>((done) => setTimeout(done, PATIENCE))
      // One that has begun may be of an older game.
      await Promise.race([enough, (work ?? Promise.resolve()).then(refresh)])
    },
    rest(now) {
      resting = now
      plan()
    },
    dispose() {
      clearTimeout(timer)
      stop()
    },
  }
}
