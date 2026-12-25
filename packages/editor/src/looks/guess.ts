// What a drawing needs besides its pixels, guessed, so that nobody has to care: its shape, its anchor and its record.
import { type Asset, type Look, newId, type SceneView } from '@knockabout/model'
import { chance, solidPart, thingOfPicture } from '../things/make.ts'
import type { Raster } from './raster.ts'

export type Guess = Pick<Look, 'anchor' | 'shape' | 'solidHeight'>
/** The same guess as for a picture that is brought in. */
export function guessFor(raster: Raster, density: number, view: SceneView): Guess {
  const { width, height } = raster
  const made = { asset: { id: 'a' } as Asset, width, height, solid: solidPart(raster) }
  const look = thingOfPicture('', made, density, view).looks[0] as Look
  return { anchor: look.anchor, shape: look.shape, solidHeight: look.solidHeight }
}
const near = (a: number, b: number) => Math.abs(a - b) < 0.001
const alike = (a: unknown, b: unknown): boolean => {
  if (typeof a === 'number' && typeof b === 'number') return near(a, b)
  if (typeof a !== 'object' || typeof b !== 'object' || !a || !b) return a === b
  const keys = Object.keys(a)
  return (
    keys.length === Object.keys(b).length &&
    keys.every((key) => alike((a as Record<string, unknown>)[key], (b as Record<string, unknown>)[key]))
  )
}
/** What to change with the picture: only what still is as we guessed it, and not what the maker has set. */
export function followOn(look: Look, before: Guess, after: Guess): Partial<Guess> {
  // The shape is measured from the anchor, so they go together.
  const both = alike(look.anchor, before.anchor) && alike(look.shape, before.shape)
  return {
    ...(both ? { anchor: after.anchor, shape: after.shape } : {}),
    ...(near(look.solidHeight, before.solidHeight) ? { solidHeight: after.solidHeight } : {}),
  }
}

/** The record of a drawing. One made from somebody's picture still names them, as most licences ask. */
export function recordOf(
  file: { sha: string; bytes: number; width: number; height: number },
  from: Asset | undefined,
  own: { name: string; author: string },
): Asset {
  const { sha, bytes, width, height } = file
  const about: Pick<Asset, 'name' | 'author' | 'sourceUrl' | 'licence' | 'licenceText' | 'origin'> = from
    ? {
        name: from.name,
        ...{ author: from.author, sourceUrl: from.sourceUrl, licence: from.licence },
        ...(from.licenceText === undefined ? {} : { licenceText: from.licenceText }),
        // It is no longer the one from the Shelf.
        origin: from.origin === 'shelf' ? 'import' : from.origin,
      }
    : {
        name: own.name,
        ...{
          author: own.author,
          sourceUrl: '',
          licence: 'custom',
          licenceText: 'Drawn by the maker of this game',
        },
        origin: 'drawn',
      }
  return {
    id: newId('asset', chance),
    kind: 'image',
    file: `assets/${sha}.png`,
    bytes,
    width,
    height,
    ...about,
  }
}
