// New Things and tiles from drawings, files and words. Everything that touches a canvas is here.
import { checkMedia, cleanMedia, OURS } from '@knockabout/format'
import {
  type Asset,
  type Look,
  newId,
  type ProjectDoc,
  type SceneView,
  type Thing,
  type Tileset,
  TRAITS,
  type ValueDef,
} from '@knockabout/model'
import type { ProjectSession } from '@knockabout/store'
import { pngOf } from '../shell/ui/png.ts'
import { type Drawing, FLAT_TILES, ISOMETRIC_TILES, plainShapes, sheetOf } from './drawings.ts'
import { guessInk, inkOn } from './ink.ts'

export const chance = () => crypto.getRandomValues(new Uint32Array(1))[0]! / 2 ** 32
export type Keep = Pick<ProjectSession, 'addAsset'>
const DENSITY = 4
const LARGEST_SIDE = 4096
const LARGEST_FILE = 50 * 1024 * 1024

/** "Crab", then "Crab 2". */
export function freeName(taken: Iterable<{ name: string }>, name: string): string {
  const names = new Set([...taken].map((each) => each.name))
  if (!names.has(name)) return name
  let n = 2
  while (names.has(`${name} ${n}`)) n++
  return `${name} ${n}`
}
export interface Made {
  asset: Asset
  /** Of one frame. */
  width: number
  height: number
  /** The part that is not see-through, in picture pixels. */
  solid: { x: number; y: number; w: number; h: number }
}
function penOf(canvas: HTMLCanvasElement) {
  const pen = canvas.getContext('2d', { willReadFrequently: true })
  if (!pen) throw new Error('This browser cannot draw a picture.')
  return pen
}
async function drawn(image: CanvasImageSource, width: number, height: number) {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const pen = penOf(canvas)
  pen.drawImage(image, 0, 0, width, height)
  return { canvas, solid: solidPart(pen.getImageData(0, 0, width, height)) }
}
/** The box around everything that is more than faintly there. */
export function solidPart({
  data,
  width,
  height,
}: Pick<ImageData, 'data' | 'width' | 'height'>): Made['solid'] {
  let [x0, y0, x1, y1] = [width, height, -1, -1]
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if ((data[(y * width + x) * 4 + 3] ?? 0) < 32) continue
      x0 = Math.min(x0, x)
      x1 = Math.max(x1, x)
      y0 = Math.min(y0, y)
      y1 = Math.max(y1, y)
    }
  }
  return x1 < 0 ? { x: 0, y: 0, w: width, h: height } : { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 }
}
/** Up to this many pixels a PNG is written at once: tens of milliseconds. All our own pictures are smaller. */
export const SMALL = 1024 * 1024
/** How long a browser may take over a larger one, in ms. */
const PATIENCE = 1500
/**
 * `toBlob` works while the browser is idle. Chromium waits a second for that, and up to ten more where it never is:
 * a click that places the picture would seem forgotten. So after a while it is written at once.
 */
const bytesOf = async (canvas: HTMLCanvasElement) => {
  if (canvas.width * canvas.height <= SMALL) return pngOf(canvas)
  const blob = await new Promise<Blob | null>((done) => {
    canvas.toBlob(done, 'image/png')
    setTimeout(() => done(null), PATIENCE)
  })
  return blob ? new Uint8Array(await blob.arrayBuffer()) : pngOf(canvas)
}
const loaded = async (url: string) => {
  const image = new Image()
  image.src = url
  await image.decode()
  return image
}

/** One of our own drawings, as a PNG in the project. A drawing that is there already is used again. */
export async function assetOfDrawing(drawing: Drawing, keep: Keep, known: readonly Asset[]): Promise<Made> {
  const { sheet } = drawing
  const image = await loaded(`data:image/svg+xml;charset=utf-8,${encodeURIComponent((sheet ?? drawing).svg)}`)
  const { naturalWidth: width, naturalHeight: height } = image
  const { canvas, solid: whole } = await drawn(image, width, height)
  // Of several frames the first says how large it is.
  const wide = width / (sheet?.looks.reduce((sum, look) => sum + look.frames, 0) ?? 1)
  const solid = sheet ? solidPart(penOf(canvas).getImageData(0, 0, wide, height)) : whole
  const bytes = await bytesOf(canvas)
  const file = `assets/${await keep.addAsset(bytes)}.png`
  const asset: Asset = known.find((each) => each.file === file) ?? {
    ...{
      id: newId('asset', chance),
      name: drawing.name,
      kind: 'image',
      file,
      bytes: bytes.length,
      width,
      height,
    },
    ...{ author: OURS, sourceUrl: '', licence: 'CC0-1.0', origin: 'drawn' },
  }
  return { asset, width: wide, height, solid }
}

export type Import = { ok: true; made: Made; name: string } | { ok: false; words: string }
/**
 * The file as it is, without what it says about its place, time and camera. Null if it has to be drawn again: another
 * type, a turned photo, which not every browser would turn back, or a picture that moves, of which we keep the first.
 */
export async function keptAsItIs(file: Pick<File, 'type' | 'arrayBuffer'>) {
  const type = ({ 'image/png': 'png', 'image/webp': 'webp' } as const)[file.type]
  if (!type) return null
  const clean = cleanMedia(new Uint8Array(await file.arrayBuffer()), type)
  if (!clean || clean.turned || !checkMedia(clean.bytes, type).ok) return null
  return { bytes: clean.bytes, type }
}
/** Browsers read different labels to know how a photo was held. So the clean one is looked at, and compared. */
async function looksLike(canvas: HTMLCanvasElement, bytes: Uint8Array<ArrayBuffer>, type: string) {
  const url = URL.createObjectURL(new Blob([bytes], { type: `image/${type}` }))
  try {
    const { width, height } = canvas
    const image = await loaded(url)
    if (image.naturalWidth !== width || image.naturalHeight !== height) return false
    const other = (await drawn(image, width, height)).canvas
    const [a, b] = [canvas, other].map(
      (each) => each.getContext('2d')?.getImageData(0, 0, width, height).data,
    )
    return a !== undefined && b !== undefined && a.every((part, i) => part === b[i])
  } catch {
    return false
  } finally {
    URL.revokeObjectURL(url)
  }
}
/** A picture from the maker's computer. PNG and WebP keep their pixels as they are; others are drawn again as PNG. */
export async function assetOfFile(file: File, keep: Keep, author: string): Promise<Import> {
  const name =
    file.name
      .replace(/\.\w+$/, '')
      .replace(/[_-]+/g, ' ')
      .trim()
      .slice(0, 60) || 'Picture'
  const refuse = (words: string): Import => ({ ok: false, words })
  if (file.size > LARGEST_FILE) return refuse(`${file.name} is larger than 50 MB. Try a smaller picture.`)
  let image: ImageBitmap | HTMLImageElement
  const url = URL.createObjectURL(file)
  try {
    image = await loaded(url)
  } catch {
    return refuse(`${file.name} could not be read as a picture. Try a PNG, WebP or JPEG file.`)
  } finally {
    URL.revokeObjectURL(url)
  }
  const [width, height] = [image.naturalWidth || 256, image.naturalHeight || 256]
  if (Math.max(width, height) > LARGEST_SIDE)
    return refuse(
      `${file.name} is wider or taller than ${LARGEST_SIDE} pixels. Make it smaller, then try again.`,
    )
  const { canvas, solid } = await drawn(image, width, height)
  let own = await keptAsItIs(file)
  if (!own || !(await looksLike(canvas, own.bytes, own.type))) {
    const again = await bytesOf(canvas)
    // Some browsers write a label of their own.
    own = { type: 'png', bytes: cleanMedia(again, 'png')?.bytes ?? again }
  }
  const { bytes, type } = own
  const asset: Asset = {
    ...{ id: newId('asset', chance), name, kind: 'image', bytes: bytes.length, width, height },
    ...{ file: `assets/${await keep.addAsset(bytes)}.${type}` },
    // We do not know, so we do not claim. Credits, in Share, asks.
    ...{ author, sourceUrl: '', licence: 'custom', licenceText: 'Not stated', origin: 'import' },
  }
  return { ok: true, name, made: { asset, width, height, solid } }
}

/**
 * A picture Thing with a Look, and a shape fitted to what is drawn. In an isometric scene it stands on its lowest edge,
 * with a square footprint.
 */
export function thingOfPicture(
  name: string,
  { asset, width, height, solid }: Made,
  density: number,
  view: SceneView,
): Thing {
  const unit = (n: number) => Math.round(n / density)
  const stands = view.kind === 'isometric'
  const foot = solid.y + solid.h
  const anchor = stands
    ? { x: (solid.x + solid.w / 2) / density, y: (foot - Math.min(solid.h, solid.w) / 6) / density }
    : { x: width / density / 2, y: height / density / 2 }
  const side = Math.max(4, unit(solid.w * 0.6))
  const shape: Look['shape'] = stands
    ? { kind: 'box', x: -side / 2, y: -side / 2, w: side, h: side }
    : {
        kind: 'box',
        ...{ x: Math.round(solid.x / density - anchor.x), y: Math.round(solid.y / density - anchor.y) },
        ...{ w: Math.max(1, unit(solid.w)), h: Math.max(1, unit(solid.h)) },
      }
  const look: Look = {
    ...{ id: newId('look', chance), name: 'Usual', madeFor: 'both', fps: 8, repeats: 'loop', anchor, shape },
    facings: [{ frames: [{ image: asset.id, x: 0, y: 0, w: width, h: height }] }],
    solidHeight: Math.max(1, unit(solid.h * 0.8)),
    ...(density === 1 ? {} : { density }),
  }
  return { id: newId('thing', chance), name, kind: 'picture', looks: [look], traits: [], values: [] }
}
/** One of our own pictures, made for this kind of scene with `drawingFor`. */
export function thingOfReady(name: string, drawing: Drawing, made: Made, view: SceneView): Thing {
  // A block keeps its size: it fills one square.
  const part = view.kind === 'isometric' && drawing.block ? 1 : (drawing.part ?? 1)
  const thing = thingOfPicture(name, made, DRAWING_DENSITY / part, view)
  const [look] = thing.looks
  if (!look) return thing
  const stands = view.kind === 'isometric'
  const { trait } = drawing
  if (trait && TRAITS[trait].views.includes(view.kind))
    thing.traits.push({ type: trait, on: true, settings: {} })
  if (drawing.body) {
    const [x, y, w, h] = [drawing.body.x, drawing.body.y, drawing.body.w, drawing.body.h].map(
      (n) => Math.round(n * part * 2) / 2,
    ) as [number, number, number, number]
    look.shape = stands
      ? { kind: 'box', x: -w / 2, y: -w / 2, w, h: w }
      : { kind: 'box', x: x - look.anchor.x, y: y - look.anchor.y, w, h }
    if (stands) look.anchor.x = x + w / 2
  }
  if (drawing.sheet) {
    const { width: w, height: h, asset } = made
    let at = 0
    thing.looks = drawing.sheet.looks.map(({ name, fps, frames, letsThrough }, i) => ({
      ...{ ...structuredClone(look), name, fps, id: i === 0 ? look.id : newId('look', chance) },
      ...(letsThrough && { shape: { kind: 'none' as const } }),
      facings: [
        { frames: Array.from({ length: frames }, () => ({ image: asset.id, x: w * at++, y: 0, w, h })) },
      ],
    }))
  }
  // Who goes left is the same picture the other way round. On isometric ground, that is towards the south and west.
  if (drawing.group === 'Characters' || drawing.group === 'Monsters')
    for (const { facings } of thing.looks)
      facings.push(
        ...(stands
          ? [{ mirrorOf: 0 }, { mirrorOf: 0 }, null]
          : [null, null, null, { mirrorOf: 0 }, null, null, null]),
      )
  if (!stands || !drawing.block) return thing
  // A block: its foot is the diamond at the bottom of the picture, twice as wide as high, and one square on the ground.
  const { width, height, tall } = drawing.block
  const side = width / 2
  look.anchor = { x: width / 2, y: height - width / 4 }
  look.shape = { kind: 'box', x: -side / 2, y: -side / 2, w: side, h: side }
  look.solidHeight = tall
  return thing
}
/** Our first guess: up to 64 px tall it keeps its size, and larger ones become a quarter. Spec 04 section 6. */
export const guessDensity = (height: number) => (height <= 64 ? 1 : DENSITY)
export const DRAWING_DENSITY = DENSITY

export function thingOfWords(project: ProjectDoc, kind: 'text' | 'button', background: string): Thing {
  const name = freeName(project.things, kind === 'text' ? 'Message' : 'Button')
  const text = {
    ...{
      content: kind === 'text' ? 'Hello' : 'Press me',
      size: 20,
      colour: inkOn(background),
      align: 'centre' as const,
    },
    ...{ width: 160, height: 32 },
  }
  return guessInk({ id: newId('thing', chance), name, kind, looks: [], traits: [], values: [], text })
}

/** Words that show the game's Score, and the Value itself if the game has none yet. */
export function scoreCounter(project: ProjectDoc, background: string): { thing: Thing; values: ValueDef[] } {
  const known = project.values.find(({ name, type }) => name.toLowerCase() === 'score' && type === 'number')
  const score: ValueDef = known ?? {
    ...{ id: newId('value', chance), name: freeName(project.values, 'Score'), type: 'number', start: 0 },
  }
  const words = thingOfWords(project, 'text', background)
  const content = { f: `${JSON.stringify(`${score.name} `)} & [${score.id}]` }
  return {
    thing: {
      ...words,
      name: freeName(project.things, 'Score counter'),
      text: { ...(words.text as NonNullable<Thing['text']>), content },
    },
    values: known ? [] : [score],
  }
}

/** Our plain tiles, for a flat or an isometric scene. */
export async function plainTiles(view: SceneView, keep: Keep, known: readonly Asset[]) {
  const isometric = view.kind === 'isometric'
  const tiles = isometric ? ISOMETRIC_TILES : FLAT_TILES
  const size = isometric ? 64 : 32
  const { asset } = await assetOfDrawing(sheetOf(tiles, size), keep, known)
  const tileset: Tileset = {
    ...{ id: newId('tileset', chance), name: 'Plain tiles', image: asset.id, view: view.kind },
    ...{ tileWidth: size * DENSITY, tileHeight: size * DENSITY, margin: 0, spacing: 0, density: DENSITY },
    tiles: tiles.map(({ shape, height }) => ({ shape, height })),
  }
  return { asset, tileset }
}

/** For a scene that changes its view: plain coloured shapes, still Solid or open, until better ones are chosen. */
export async function standInTiles(old: Tileset, view: SceneView, keep: Keep, known: readonly Asset[]) {
  const isometric = view.kind === 'isometric'
  const size = isometric ? 64 : 32
  const tiles = plainShapes(old.tiles, isometric)
  const { asset } = await assetOfDrawing(sheetOf(tiles, size), keep, known)
  const tileset: Tileset = {
    ...{ id: newId('tileset', chance), name: `${old.name} (${view.kind})`, image: asset.id, view: view.kind },
    ...{ tileWidth: size * DENSITY, tileHeight: size * DENSITY, margin: 0, spacing: 0, density: DENSITY },
    tiles: old.tiles,
  }
  return { asset: { ...asset, name: 'Plain shapes' }, tileset }
}
