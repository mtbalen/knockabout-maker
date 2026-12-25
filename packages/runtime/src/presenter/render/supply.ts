// Has a scene's pictures ready at the right size, and says when more are. Play and the Stage share it.
import type { AssetId, ProjectDoc, ProjectIndex, SceneId } from '@knockabout/model'
import type { AssetSource } from '../../api.ts'
import { recordedEdges } from '../../edge-record.ts'
import { scenesNext } from '../../scene-uses.ts'
import { type Files, namesOf, readFiles } from './files.ts'
import type { Screen } from './screen.ts'

/** Pictures and text are made again once the size has been steady this long. */
const STEADY = 200

export interface Supply {
  readonly files: Files | null
  /** Reads the files of a project. False if a later call took over. */
  read(project: ProjectDoc, source: AssetSource): Promise<boolean>
  /** Makes the pictures of a scene now, whatever is there. Gives back those that could not be read. */
  make(index: ProjectIndex, scene: SceneId): Promise<AssetId[]>
  /** Can this scene be drawn? If its pictures are not all there, they are started on. */
  ready(index: ProjectIndex, scene: SceneId): boolean
  /** Once in each picture of a running game: a little of the scenes that can come next, when there is nothing else to do. */
  ahead(index: ProjectIndex, scene: SceneId): void
  /** Device pixels for each unit on this screen. */
  setScale(scale: number): void
  readonly textScale: number
  forget(): void
  destroy(): void
}
/** `changed` is called when there is something new to draw. */
export function createSupply(
  screen: Screen,
  changed: () => void,
  /** How many times its own size a picture may be drawn. */
  closest: (project: ProjectDoc) => number = () => 1,
): Supply {
  let most = 1
  let files: Files | null = null
  let names = new Map<AssetId, string>()
  let from: AssetSource | null = null
  let reading = 0
  let scale = 1
  let textScale = 0
  let timer: ReturnType<typeof setTimeout> | undefined
  let made: { project: ProjectDoc; scene: SceneId } | null = null
  let making: { index: ProjectIndex; scene: SceneId } | null = null
  let latest: { index: ProjectIndex; scene: SceneId } | null = null
  let planned: { index: ProjectIndex; scene: SceneId } | null = null
  let gone = false

  const same = (a: { index: ProjectIndex; scene: SceneId } | null, index: ProjectIndex, scene: SceneId) =>
    a?.index === index && a.scene === scene
  const nextOf = (index: ProjectIndex, scene: SceneId) => {
    const from = index.scenes.get(scene)
    return from ? scenesNext(index, from) : []
  }
  const supply: Supply = {
    get files() {
      return files
    },
    async read(project, source) {
      const mine = ++reading
      const next = await readFiles(project, source, files && from ? { source: from, names, files } : null)
      const edges = await recordedEdges(source.edges, next.images)
      if (mine !== reading || gone) return false
      files = next
      from = source
      names = namesOf(project)
      most = closest(project)
      screen.pictures.setFiles(next.images, names, edges)
      next.missing.push(...(await screen.words.setFonts(next.fonts)))
      return mine === reading && !gone
    },
    async make(index, scene) {
      const job = { index, scene }
      making = job
      latest = job
      const soon = planned ? nextOf(index, scene) : []
      planned = null
      const bad = await screen.pictures.prepare(index, scene, scale * most, soon)
      if (gone || making !== job) return []
      making = null
      // Null: the context was lost meanwhile. It is asked for again when that is over.
      if (bad) made = { project: index.project, scene }
      changed()
      return bad ?? []
    },
    ready(index, scene) {
      if (!files) return false
      if (made?.project !== index.project || made.scene !== scene) {
        if (!same(making, index, scene)) supply.make(index, scene).catch(console.error)
      } else if (screen.pictures.lacks && !making) supply.make(index, scene).catch(console.error)
      // In the scene already shown, what is there is drawn until the rest has come.
      return made?.scene === scene
    },
    ahead(index, scene) {
      if (making || timer !== undefined || made?.project !== index.project || made.scene !== scene) return
      if (!same(planned, index, scene)) {
        planned = { index, scene }
        screen.pictures.ahead(index, nextOf(index, scene), scale * most)
      }
      screen.pictures.work()
    },
    setScale(next) {
      if (textScale === 0) textScale = next
      if (next === scale) return
      scale = next
      clearTimeout(timer)
      timer = setTimeout(() => {
        timer = undefined
        planned = null
        textScale = scale
        if (latest && screen.pictures.isTooSmall(scale * most))
          supply.make(latest.index, latest.scene).catch(console.error)
        changed()
      }, STEADY)
    },
    get textScale() {
      return textScale || scale
    },
    forget() {
      made = null
      planned = null
      making = null
    },
    destroy() {
      gone = true
      clearTimeout(timer)
    },
  }
  return supply
}
