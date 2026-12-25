// From an item of the library to what a game holds: its own copies of the files, with who made them, and fresh ids.
import { authorOf, type ShelfItem, type Source } from '@knockabout/format'
import {
  type Asset,
  type Control,
  type Layer,
  type Look,
  newId,
  type ProjectDoc,
  type Scene,
  type Thing,
  type Tileset,
} from '@knockabout/model'
import type { ProjectSession } from '@knockabout/store'
import { isSteered, steeredIn } from '../stage/steered.ts'
import { controlsFor } from '../things/controls.ts'
import { chance, freeName, type Keep } from '../things/make.ts'
import { imagesOf } from './commands.ts'
import { bytesFor } from './fetch.ts'
import type { LibraryFile, LibraryMusic, LibrarySound, SetContents } from './library.ts'

export type Placed = SetContents['items'][number]
const sourceIn = (sources: readonly Source[], id: string): Source => {
  const found = sources.find((each) => each.id === id)
  if (!found) throw new Error(`The library does not say who made it: ${id}`)
  return found
}
/** "Knockabout (made with AI), from a model by Kay Lousberg". */
export const makersOf = (sources: readonly Source[], source: string, from: readonly string[] = []) =>
  authorOf(
    sourceIn(sources, source),
    from.map((id) => sourceIn(sources, id)),
  )

/** A sound or a track that has a file, and not a recipe. */
export type HeardFile = Extract<LibrarySound, { file: LibraryFile }> | LibraryMusic
/** The record of a sound or a track. It needs no waiting: the list says all of it. `bringFile` gets the file. */
export function assetOfHeard(
  item: HeardFile,
  { sources, assets }: { sources: readonly Source[]; assets: readonly Asset[] },
): Asset {
  const file = `assets/${item.file.sha}.${item.file.ext}`
  const kind = 'mood' in item ? 'music' : 'sound'
  const { name, seconds, loopStart, loopEnd } = item
  const { sourceUrl, licence } = sourceIn(sources, item.source)
  return (
    assets.find((each) => each.file === file && each.kind === kind) ?? {
      ...{ id: newId('asset', chance), name, kind, file, bytes: item.file.bytes, seconds },
      ...(loopStart === undefined || loopEnd === undefined ? {} : { loopStart, loopEnd }),
      ...{ author: makersOf(sources, item.source), sourceUrl, licence },
      ...{ origin: 'shelf', shelfId: item.id, revision: 1 },
    }
  )
}
/** Puts the file into the browser's store of files, from where games take it. */
export async function bringFile(
  file: LibraryFile,
  session: Keep & Partial<Pick<ProjectSession, 'asset'>>,
): Promise<void> {
  await session.addAsset(await bytesFor(file, session), file.sha)
}

/** Sounds and tracks of ours whose file never came, because the internet was away. Those that come now work from now on. */
export async function mend(assets: readonly Asset[], session: Pick<ProjectSession, 'addAsset' | 'asset'>) {
  for (const { origin, kind, file, bytes } of assets) {
    const [, sha = '', ext] = /^assets\/(\w+)\.(wav|mp3)$/.exec(file) ?? []
    if (origin !== 'shelf' || (kind !== 'sound' && kind !== 'music') || !ext) continue
    if (await session.asset(sha).catch(() => null)) continue
    await bringFile({ sha, ext: ext as LibraryFile['ext'], bytes }, session).catch(() => {})
  }
}

/** The pictures of an item, stored, with new ids. `images`: from the item's own ids to those of the game. */
async function picturesOf(item: Placed, sources: readonly Source[], known: readonly Asset[], session: Keep) {
  await Promise.all(item.stored.map((file) => bringFile(file, session)))
  const { sourceUrl, licence } = sourceIn(sources, item.source)
  const images = new Map<string, string>()
  const assets = item.files.map((file): Asset => {
    const { id: own, name = item.name, ...rest } = file
    const asset = known.find((each) => each.file === file.file && each.kind === 'image') ?? {
      ...{ ...rest, id: newId('asset', chance), name, author: makersOf(sources, item.source, item.from) },
      ...{ sourceUrl, licence, origin: 'shelf' as const, shelfId: item.id, revision: item.revision },
    }
    images.set(own, asset.id)
    return asset
  })
  return { assets, images }
}
const withImages = (look: Look, images: ReadonlyMap<string, string>): Look => ({
  ...structuredClone(look),
  id: newId('look', chance),
  facings: look.facings.map((facing) =>
    facing && 'frames' in facing
      ? {
          frames: facing.frames.map((frame) => ({ ...frame, image: images.get(frame.image) ?? frame.image })),
        }
      : facing,
  ),
})

interface Around {
  project: ProjectDoc
  scene: Scene
  sources: readonly Source[]
  session: Keep
}
/** Its Looks, for a Thing that is there already. */
export async function looksOf(item: Placed & { thing: Thing }, { project, sources, session }: Around) {
  const { assets, images } = await picturesOf(item, sources, project.assets, session)
  return { assets, looks: item.thing.looks.map((look) => withImages(look, images)) }
}
/** A whole new Thing, with the controls that it listens to. */
export async function thingOf(
  item: Placed & { thing: Thing },
  around: Around,
): Promise<{ thing: Thing; assets: Asset[]; controls: Control[] }> {
  const { project, scene } = around
  const { assets, looks } = await looksOf(item, around)
  const steered = steeredIn(project, scene)[0]?.thing ?? project.things.find((thing) => isSteered(thing))
  const traits = structuredClone(item.thing.traits)
  // Somebody who chases needs somebody to chase.
  for (const { type, settings } of traits)
    if (type === 'chaser') {
      if (!settings.target && steered) settings.target = steered.id
      // It notices from anywhere: with the usual 300 px it would just stand there in a larger scene.
      settings.range ??= 0
    }
  const thing: Thing = {
    ...structuredClone(item.thing),
    ...{ id: newId('thing', chance), name: freeName(project.things, item.name), looks, traits },
  }
  const controls = traits
    .map(({ type, settings }) => controlsFor(project, type, settings.controlledBy, chance))
    .find((each) => each.length > 0)
  return { thing, assets, controls: controls ?? [] }
}
export async function tilesetOf(item: Placed & { tileset: Tileset }, around: Around) {
  const { project, sources, session, scene } = around
  const { assets, images } = await picturesOf(item, sources, project.assets, session)
  const [asset] = assets as [Asset]
  const image = images.get(item.tileset.image) ?? item.tileset.image
  const there = project.tilesets.find((each) => each.image === image)
  if (there) return { asset, tileset: there }
  // One tile fills one square of the ground.
  const across = scene.view.tile.width * (scene.view.kind === 'isometric' ? 2 : 1)
  const density = item.tileset.tileWidth / across
  const { density: _, ...set } = structuredClone(item.tileset)
  const tileset: Tileset = {
    ...{ ...set, id: newId('tileset', chance), image, name: freeName(project.tilesets, item.name) },
    ...(density === 1 ? {} : { density }),
  }
  return { asset, tileset }
}
/** The parts of a backdrop: a Thing with a Look for each layer, and the layers. */
export async function backdropParts(item: Placed, { project, sources, session }: Around) {
  const { assets, images } = await picturesOf(item, sources, project.assets, session)
  const { colour, layers: told } = item.backdrop ?? {
    colour: '#000000',
    layers: item.files.map(({ id }) => ({ image: id, follows: 0 })),
  }
  const wanted = told.map(({ image }) => images.get(image) ?? image)
  const there = project.things.find(({ looks }) => looks.flatMap(imagesOf).join() === wanted.join())
  const thing: Thing = there ?? {
    ...{ id: newId('thing', chance), name: freeName(project.things, item.name), kind: 'picture' },
    ...{ traits: [], values: [] },
    looks: wanted.map((image, i): Look => {
      const { width = 640, height = 360 } = assets.find(({ id }) => id === image) ?? {}
      const density = width / 640
      return {
        ...{ id: newId('look', chance), name: `Layer ${i + 1}`, madeFor: 'both', fps: 8, repeats: 'loop' },
        ...{
          facings: [{ frames: [{ image, x: 0, y: 0, w: width, h: height }] }],
          anchor: { x: 320, y: 180 },
        },
        ...{ shape: { kind: 'none' }, solidHeight: 0 },
        ...(density === 1 ? {} : { density }),
      }
    }),
  }
  const layers = told.map(
    ({ follows }, i): Layer => ({
      ...{
        id: newId('layer', chance),
        name: told.length === 1 ? 'Backdrop' : `Backdrop ${i + 1}`,
        fixed: false,
      },
      // From above one walks up and down too, and what lies around goes past that way as well.
      ...{
        parallax: { x: follows, y: item.view === 'side' ? 0 : follows },
        opacity: 100,
        visible: true,
        editor: { locked: true },
      },
    }),
  )
  return { thing, assets, layers, colour }
}
/** In one line, for people: where it is from. */
export function originOf(
  sources: readonly Source[],
  { source, from = [] }: Pick<ShelfItem, 'source' | 'from'>,
) {
  return `By ${makersOf(sources, source, from)}. Free to use (CC0).`
}
