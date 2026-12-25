// What the Shelf changes in a game. Ids come in the args, so that doing it again gives the same.
import type {
  Asset,
  CopyPlacement,
  Layer,
  Look,
  ProjectDoc,
  Scene,
  SceneId,
  Thing,
  ThingId,
} from '@knockabout/model'
import { toScreen } from '@knockabout/runtime/view'
import { produce } from 'immer'
import { dropUnused } from '../looks/commands.ts'
import type { AnyCommand, Command } from '../state/index.ts'

const sceneNamed = (project: ProjectDoc, id: SceneId) =>
  project.scenes.find((scene) => scene.id === id)?.name ?? 'the scene'
const withAssets = (project: ProjectDoc, assets: readonly Asset[]): ProjectDoc => {
  const known = new Set(project.assets.map(({ id }) => id))
  const news = assets.filter(({ id }) => !known.has(id))
  return news.length === 0 ? project : { ...project, assets: [...project.assets, ...news] }
}

/** Null: no music. What nothing uses any more leaves the game. */
export const setMusic: Command<{ scene: SceneId; asset: Asset | null }> = {
  id: 'shelf.setMusic',
  label: (project, { scene, asset }) =>
    asset
      ? `play ${asset.name} in ${sceneNamed(project, scene)}`
      : `no music in ${sceneNamed(project, scene)}`,
  run: (project, { scene, asset }) => {
    // A file of the maker's own stays in the list, or it would have to be brought in again.
    const old = project.scenes.find(({ id }) => id === scene)?.music
    const was = project.assets.find(({ id, origin }) => id === old && origin === 'shelf')?.id
    const next = produce(withAssets(project, asset ? [asset] : []), (draft) => {
      const found = draft.scenes.find(({ id }) => id === scene)
      if (!found) return
      if (asset) found.music = asset.id
      else delete found.music
    })
    return was && was !== asset?.id ? dropUnused(next, [was]) : next
  },
  where: (_, { scene }) => ({ scene, selection: { kind: 'nothing' } }),
}

// ---- Backdrops. One Thing has a Look for each layer. Its Copies lie side by side, as many as the view can come past.
const NAME = 'Backdrop'
const SIZE = { width: 640, height: 360 }
const isBackdropLayer = (layer: Layer) =>
  layer.name.startsWith(NAME) &&
  !layer.fixed &&
  !layer.tiles &&
  // From the side it goes past sideways alone. A layer of the ground itself goes with the view in full.
  (layer.parallax.y === 0 || (layer.parallax.y === layer.parallax.x && layer.parallax.x < 1))
/** The Thing behind this scene, if there is one. */
export function backdropOf(project: ProjectDoc, scene: Scene): Thing | null {
  const layers = new Set(scene.layers.filter(isBackdropLayer).map(({ id }) => id))
  const copy = scene.copies.find(({ layer }) => layers.has(layer))
  return project.things.find(({ id }) => id === copy?.thing) ?? null
}
/** Where the middles of the pictures are, for a layer that goes by at `follows` of the speed of the ground. */
export function spots(
  project: Pick<ProjectDoc, 'viewSize'>,
  scene: Scene,
  follows: { x: number; y: number },
) {
  const { viewSize } = project
  const scale = Math.max(viewSize.width / SIZE.width, viewSize.height / SIZE.height)
  // How far the view's middle can go. In an isometric scene, the corners are at the sides, on top and below.
  const { width: w, height: h } = scene
  const corners = [
    [0, 0],
    [w, 0],
    [0, h],
    [w, h],
  ].map(([x, y]) => toScreen(scene.view, { x: x as number, y: y as number }, 0))
  const along = (ends: readonly number[], view: number, by: number, picture: number) => {
    const [from, to] = [Math.min(...ends), Math.max(...ends)]
    const middle = (from + to) / 2
    const least = Math.min(middle, from + view / 2)
    const most = Math.max(middle, to - view / 2)
    const first = Math.floor(((least - view / 2) * by) / picture)
    const last = Math.ceil(((most - view / 2) * by + view) / picture)
    return Array.from({ length: Math.max(1, last - first) }, (_, i) => (first + i + 0.5) * picture)
  }
  const columns = along(
    corners.map(({ x }) => x),
    viewSize.width,
    follows.x,
    SIZE.width * scale,
  )
  const rows =
    follows.y === 0
      ? [viewSize.height / 2]
      : along(
          corners.map(({ y }) => y),
          viewSize.height,
          follows.y,
          SIZE.height * scale,
        )
  return { size: scale * 100, at: rows.flatMap((y) => columns.map((x) => ({ x, y }))) }
}
const copiesFor = (
  ...[project, scene, layer, thing, look]: [ProjectDoc, Scene, Layer, ThingId, string]
): CopyPlacement[] => {
  const { size, at } = spots(project, scene, layer.parallax)
  return at.map(({ x, y }, i) => ({
    ...{ id: `${layer.id}_${i + 1}`.replace(/^l_/, 'c_'), thing, layer: layer.id, x, y, look },
    ...(size === 100 ? {} : { size }),
  }))
}
/** After the scene has another size: as many pictures as it needs now. */
export function backdropFitted(project: ProjectDoc, id: SceneId): ProjectDoc {
  const scene = project.scenes.find((each) => each.id === id)
  const layers = scene?.layers.filter(isBackdropLayer) ?? []
  if (!scene || layers.length === 0) return project
  return produce(project, (draft) => {
    const at = draft.scenes.find((each) => each.id === id)
    if (!at) return
    for (const layer of layers) {
      const [one] = scene.copies.filter((copy) => copy.layer === layer.id)
      if (!one?.look) continue
      const others = at.copies.filter((copy) => copy.layer !== layer.id)
      at.copies = [...copiesFor(project, scene, layer, one.thing, one.look), ...others]
    }
  })
}
/** Takes the place of the one that is there. Null: none. */
export const setBackdrop: Command<{
  scene: SceneId
  /** `layers`: back to front, one for each Look of the Thing. */
  backdrop: { thing: Thing; assets: readonly Asset[]; layers: readonly Layer[]; colour: string } | null
}> = {
  id: 'shelf.setBackdrop',
  label: (project, { scene, backdrop }) =>
    backdrop
      ? `put ${backdrop.thing.name} behind ${sceneNamed(project, scene)}`
      : `take away what is behind ${sceneNamed(project, scene)}`,
  run: (before, { scene: id, backdrop }) => {
    const project = withAssets(before, backdrop?.assets ?? [])
    const was = project.scenes.find((each) => each.id === id)
    if (!was) return project
    const old = backdropOf(project, was)
    const next = produce(project, (draft) => {
      const scene = draft.scenes.find((each) => each.id === id)
      if (!scene) return
      const gone = new Set(scene.layers.filter(isBackdropLayer).map((layer) => layer.id))
      scene.layers = scene.layers.filter((layer) => !gone.has(layer.id))
      scene.copies = scene.copies.filter((copy) => !gone.has(copy.layer))
      if (old && !draft.scenes.some(({ copies }) => copies.some(({ thing }) => thing === old.id)))
        draft.things = draft.things.filter((thing) => thing.id !== old.id)
      if (!backdrop) return
      const { thing, layers, colour } = backdrop
      if (!draft.things.some((each) => each.id === thing.id)) draft.things.push(thing)
      scene.background = colour
      scene.layers.unshift(...layers)
      scene.copies.unshift(
        ...layers.flatMap((layer, i) =>
          copiesFor(project, was, layer, thing.id, (thing.looks[i] as Look).id),
        ),
      )
    })
    const images = old?.looks.flatMap(imagesOf) ?? []
    return dropUnused(next, images)
  },
  where: (_, { scene }) => ({ scene, selection: { kind: 'nothing' } }),
}
export const imagesOf = ({ facings }: Look): string[] =>
  facings.flatMap((facing) => (facing && 'frames' in facing ? facing.frames.map(({ image }) => image) : []))

/** Another picture for a Thing. It keeps its name, traits, rules and Copies. */
export const dress: Command<{ thing: ThingId; looks: readonly Look[]; assets: readonly Asset[] }> = {
  id: 'shelf.dress',
  label: (project, { thing }) =>
    `change the picture of ${project.things.find(({ id }) => id === thing)?.name ?? 'it'}`,
  run: (before, { thing: id, looks, assets }) => {
    const project = withAssets(before, assets)
    const old = project.things.find((each) => each.id === id)?.looks ?? []
    const elsewhere = JSON.stringify({ ...project, things: project.things.filter((each) => each.id !== id) })
    // A Look of the same name takes the place of the old one, and the first that of the first, so rules go on.
    const taken = new Set<string>()
    const ids = looks.map((look, i) => {
      const same = old.find(({ name, id }) => name === look.name && !taken.has(id))
      const place = i === 0 ? old[0] : same && same !== old[0] ? same : undefined
      if (place) taken.add(place.id)
      return place?.id ?? look.id
    })
    // One that a rule or a Copy shows stays, with its old picture, or the rule would show nothing.
    const kept = old.filter((look) => !taken.has(look.id) && elsewhere.includes(`"${look.id}"`))
    const next = produce(project, (draft) => {
      const thing = draft.things.find((each) => each.id === id)
      if (thing) thing.looks = [...looks.map((look, i) => ({ ...look, id: ids[i] as string })), ...kept]
    })
    return dropUnused(next, old.flatMap(imagesOf))
  },
  where: (_, { thing }) => ({ selection: { kind: 'things', ids: [thing] } }),
}
export const SHELF_COMMANDS: readonly AnyCommand[] = [setMusic, setBackdrop, dress]
