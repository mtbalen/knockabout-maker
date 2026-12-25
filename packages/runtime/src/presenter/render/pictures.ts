// Decoding pictures and packing them on to pages, for one scene at a time: spec 03 section 4.
import type { AssetId, Frame, Look, ProjectDoc, ProjectIndex, SceneId, Tileset } from '@knockabout/model'
import { CanvasSource, Rectangle, Texture, type TextureSource } from 'pixi.js'
import { looksUsed } from '../../scene-uses.ts'
import type { Engine } from './engine.ts'
import { standsUp } from './frames.ts'
import {
  BUDGET,
  bytesOf,
  PADDING,
  type Place,
  packPages,
  pageScale,
  type Size,
  TILE_PADDING,
} from './pack.ts'
import { type Box, type Boxes, boxKey, byImage, partOf, readBoxes } from './trim.ts'

/** Clear pixels drawn round a picture, so that its edge can move by less than a pixel. */
const CLEAR = 2
/** How far a diamond of ground is grown, in units. */
const GROWN = 1

/** A picture on a page. The rectangle is what its texture covers, in units from the top left of the frame. */
export interface Piece {
  texture: Texture
  x0: number
  y0: number
  x1: number
  y1: number
  /** The frame itself, without what is round it. */
  width: number
  height: number
}
/** A frame of a Look, a square tile, a diamond of ground, or a block. Only frames lose their clear edges. */
type Kind = 'frame' | 'tile' | 'ground' | 'block'
interface Need {
  key: string
  kind: Kind
  image: AssetId
  x: number
  y: number
  w: number
  h: number
  density: number
}
interface Page {
  source: TextureSource
  bytes: number
  keys: string[]
}

/** Only what lies side by side on the ground needs more. */
const paddingOf = ({ kind }: Need) => (kind === 'tile' || kind === 'ground' ? TILE_PADDING : PADDING)

const keyOf = (kind: Kind, { image, x, y, w, h }: Frame, density: number) =>
  [kind, image, x, y, w, h, density].join()

/** A whole frame in page pixels, and the part of it that is packed. */
interface OnPage extends Size {
  /** Page pixels for each pixel of the picture, before rounding to whole ones. */
  k: number
  part: Box
  padding: number
}
const roomsOf = (sizes: readonly OnPage[]) =>
  sizes.map(({ part, padding }) => ({ width: part.w, height: part.h, padding }))
/** One picture that goes on a page, and where it is once it is there. */
interface Part extends OnPage {
  need: Need
  place: Place
  bitmap: ImageBitmap | null
}
interface Drawn {
  need: Need
  k: number
  x: number
  y: number
  w: number
  h: number
  part: Box
  around: number
}
/** What the work ahead stops for: nothing, a file that is being decoded, or the next picture of the game. */
type Slice = undefined | Promise<unknown> | 'frame'
/** How long it goes on in one picture of the game, in ms: a tenth of the time from one to the next, so that a slow computer gets on too. */
const SLICE = { least: 3, most: 12, part: 0.1 }
/** Files that are being decoded, or are decoded. */
type Decoded = Map<AssetId, Promise<ImageBitmap | null>>
/** How many files are decoded at once. */
const TOGETHER = 8

function sizeOn(need: Need, k: number, picture: ProjectDoc['picture'], boxes: Boxes): OnPage {
  const size = { width: Math.max(1, Math.round(need.w * k)), height: Math.max(1, Math.round(need.h * k)) }
  const box = need.kind === 'frame' ? boxes.get(boxKey(need)) : undefined
  const part = partOf({ width: need.w, height: need.h }, box, size, picture === 'smooth')
  return { ...size, k, part, padding: paddingOf(need) }
}

/** Where a tile is in its picture. Null beyond the end of the set. */
export function tileFrame(tileset: Tileset, tile: number, imageWidth: number): Frame | null {
  const { tileWidth: w, tileHeight: h, margin, spacing, image, tiles } = tileset
  if (tile < 1 || tile > tiles.length) return null
  const across = Math.max(1, Math.floor((imageWidth - 2 * margin + spacing) / (w + spacing)))
  const at = tile - 1
  return {
    image,
    x: margin + (at % across) * (w + spacing),
    y: margin + Math.floor(at / across) * (h + spacing),
    w,
    h,
  }
}

/** The pictures a scene can show. */
export function picturesOf(
  index: ProjectIndex,
  sceneId: SceneId,
  /** Looks that a Copy has although nothing in the scene gives it to one: a live edit can do that. */
  also: Iterable<Look> = [],
): Map<string, Need> {
  const needs = new Map<string, Need>()
  const scene = index.scenes.get(sceneId)
  if (!scene) return needs
  const add = (kind: Kind, frame: Frame, density: number) => {
    const { image, x, y, w, h } = frame
    if (!(w > 0 && h > 0)) return
    const key = keyOf(kind, frame, density)
    needs.set(key, { key, kind, image, x, y, w, h, density })
  }
  for (const looks of [...looksUsed(index, scene).values(), also]) {
    for (const { facings, density = 1 } of looks) {
      for (const facing of facings) {
        if (facing && 'frames' in facing) for (const frame of facing.frames) add('frame', frame, density)
      }
    }
  }
  for (const { tiles } of scene.layers) {
    const tileset = tiles && index.tilesets.get(tiles.tileset)
    if (!tileset) continue
    const wide = index.assets.get(tileset.image)?.width ?? tileset.tileWidth
    const standing = new Set(tiles.blocks?.map((block) => block[3]))
    tileset.tiles.forEach((_, i) => {
      const frame = tileFrame(tileset, i + 1, wide)
      if (!frame) return
      const { density } = tileset
      const stands = standsUp(scene.view, tileset, i + 1)
      if (!stands) add(scene.view.kind === 'flat' ? 'tile' : 'ground', frame, density ?? 1)
      if (stands || (scene.view.kind === 'isometric' && standing.has(i + 1)))
        add('block', frame, density ?? 1)
    })
  }
  return needs
}

const canvasOf = (width: number, height: number, willReadFrequently = false) => {
  const canvas = document.createElement('canvas')
  Object.assign(canvas, { width, height })
  const pen = canvas.getContext('2d', { willReadFrequently })
  if (!pen) throw new Error('This browser has no room to prepare the pictures.')
  return { canvas, pen }
}
type Pen = CanvasRenderingContext2D
type Sheet = { canvas: HTMLCanvasElement; pen: Pen }

/** Stands in for a picture that is missing. */
function paintMissing(pen: Pen, x: number, y: number, w: number, h: number, square: number): void {
  for (let row = 0; row * square < h; row++) {
    for (let column = 0; column * square < w; column++) {
      pen.fillStyle = (row + column) % 2 === 0 ? '#ff40c0' : '#202020'
      const [left, top] = [column * square, row * square]
      pen.fillRect(x + left, y + top, Math.min(square, w - left), Math.min(square, h - top))
    }
  }
}
/** Repeats the outermost pixels of a square tile through its padding. */
function repeatEdges({ canvas, pen }: Sheet, x: number, y: number, w: number, h: number) {
  pen.imageSmoothingEnabled = false
  const p = TILE_PADDING
  pen.drawImage(canvas, x, y, 1, h, x - p, y, p, h)
  pen.drawImage(canvas, x + w - 1, y, 1, h, x + w, y, p, h)
  pen.drawImage(canvas, x - p, y, w + 2 * p, 1, x - p, y - p, w + 2 * p, p)
  pen.drawImage(canvas, x - p, y + h - 1, w + 2 * p, 1, x - p, y + h, w + 2 * p, p)
}
/** Is the diamond in the lower part of this picture opaque all over? `soft` pixels at its edges do not count. */
function isWholeDiamond(pen: Pen, x: number, y: number, w: number, h: number, soft: number): boolean {
  const high = Math.min(h, Math.round(w / 2))
  const { data } = pen.getImageData(x, y + h - high, w, high)
  for (let row = 0; row < high; row++) {
    const half = (w / 2) * (1 - Math.abs((2 * (row + 0.5)) / high - 1)) - soft
    for (let column = Math.ceil(w / 2 - half); column < w / 2 + half; column++) {
      if ((data[(row * w + column) * 4 + 3] as number) < 250) return false
    }
  }
  return true
}

export interface PictureStore {
  /**
   * Gives the store the files of a project. `names` are those of all the pictures that were asked for: one that is named without a file
   * is missing, and one of another name is still to come. `edges` is what is known of the clear edges in them. The rest is measured.
   */
  setFiles(
    files: ReadonlyMap<AssetId, Blob>,
    names: ReadonlyMap<AssetId, string>,
    edges?: ReadonlyMap<Blob, Map<string, Box>>,
  ): void
  /**
   * Makes the pages of a scene. `scale` is device pixels for each unit. Gives back the pictures it could not read, or
   * null if a later call took over. Pages for the scenes in `soon` stay as well, while there is room. What is still to come is left out,
   * and what was there before it stays.
   */
  prepare(
    index: ProjectIndex,
    scene: SceneId,
    scale: number,
    soon?: readonly SceneId[],
  ): Promise<AssetId[] | null>
  /**
   * Makes the pages of scenes that may come next, as far as there is room beside what is there. work() does it, a little at a time.
   * prepare() ends it, and takes over what is done.
   */
  ahead(index: ProjectIndex, scenes: readonly SceneId[], scale: number): void
  /** A few milliseconds of what ahead() was asked for, for once in each picture of the game. */
  work(): void
  /** Would this scale show pictures that were made too small for it? */
  isTooSmall(scale: number): boolean
  frame(frame: Frame, density: number): Piece | null
  /** A Copy has this Look and there is no picture for it. If that is because nobody could know, the next prepare() makes it. */
  missed(look: Look): void
  /** Has something been missed that prepare() would make? */
  readonly lacks: boolean
  tile(tileset: Tileset, tile: number, how: 'tile' | 'ground' | 'block'): Piece | null
  /** Goes up whenever pieces have moved to other pages. */
  readonly version: number
  readonly bytes: number
  readonly pages: number
  /** After a lost context: what was on the graphics card is gone. */
  forget(): void
  destroy(): void
}

export function createPictures(engine: Engine): PictureStore {
  let files: ReadonlyMap<AssetId, Blob> = new Map()
  let names: ReadonlyMap<AssetId, string> = new Map()
  let index: ProjectIndex | null = null
  let pages: Page[] = []
  /** `file` is what each was made from. Without one it is a checkerboard, and only until there is a file. */
  let made = new Map<string, { piece: Piece; need: Need; k: number; file: Blob | undefined }>()
  /** Frames are never changed in place, so each remembers its piece. */
  let known = new WeakMap<Frame, Piece>()
  let tiles = new WeakMap<Tileset, Map<string, Piece>>()
  /** Kept with each file, so that coming back to a scene reads no picture twice. */
  const trims = new WeakMap<Blob, Map<string, Box>>()
  /** Decoded for a scene that may come next, and not on a page yet. */
  let early: Decoded = new Map()
  let job: { slices: Generator<Slice, void>; waits: boolean } | null = null
  /** The Looks that a live edit left Copies of this scene with, and the Looks that were expected. */
  let also = new Set<Look>()
  let expected = new Set<Look>()
  let lacks = false
  let here: SceneId | null = null
  let version = 0
  let turn = 0
  let worked = 0

  const free = (gone: readonly Page[]) => {
    for (const { source, keys } of gone) {
      for (const key of keys) {
        made.get(key)?.piece.texture.destroy()
        made.delete(key)
      }
      source.destroy()
    }
  }
  const moved = () => {
    version++
    known = new WeakMap()
    tiles = new WeakMap()
  }
  /** Has its file been read, or found missing? */
  const isRead = (of: ProjectIndex, { image }: Need) => {
    const asset = of.assets.get(image)
    return !asset || names.get(image) === asset.file
  }
  /** Made from the file that is there now. */
  const isFresh = ({ key, image }: Need) => {
    const old = made.get(key)
    return old !== undefined && old.file === files.get(image)
  }
  const decode = async (file: Blob | undefined): Promise<ImageBitmap | null> => {
    if (!file) return null
    try {
      return await createImageBitmap(file)
    } catch {
      return null
    }
  }

  const scaleFor = (need: Need, picture: ProjectDoc['picture'], scale: number) =>
    pageScale({ width: need.w, height: need.h }, need.density, picture, scale)
  /** Halves the densest pictures until all fit. `more` is what stays from before. */
  const fitBudget = (
    needs: readonly Need[],
    ks: number[],
    { picture, more, boxes }: { picture: ProjectDoc['picture']; more: number; boxes: Boxes },
  ) => {
    const sizes = () => needs.map((need, i) => sizeOn(need, ks[i] as number, picture, boxes))
    for (;;) {
      const now = sizes()
      const packed = packPages(roomsOf(now))
      const finest = Math.max(...needs.map(({ density }, i) => density * (ks[i] as number)))
      if (bytesOf(packed.pages, picture === 'smooth') + more <= BUDGET || finest <= 0.25)
        return { ...packed, sizes: now }
      needs.forEach(({ density }, i) => {
        const k = ks[i] as number
        if (density * k >= finest * 0.75) ks[i] = k / 2
      })
    }
  }

  /** Finds what is clear round the frames that are still to be packed. */
  const trim = (
    needs: readonly Need[],
    bitmaps: ReadonlyMap<AssetId, ImageBitmap | null>,
    boxes: Map<string, Box>,
    from: ReadonlyMap<AssetId, Blob>,
  ) => {
    for (const [image, frames] of byImage(needs.filter(({ kind }) => kind === 'frame'))) {
      const [bitmap, file] = [bitmaps.get(image), from.get(image)]
      if (!bitmap || !file) continue
      const known = trims.get(file) ?? new Map<string, Box>()
      trims.set(file, known)
      const unread = frames.filter((frame) => !known.has(boxKey(frame)))
      if (unread.length > 0) readBoxes(bitmap, unread, known)
      for (const frame of frames) {
        const box = known.get(boxKey(frame))
        if (box) boxes.set(boxKey(frame), box)
      }
    }
  }

  const kept = () => pages.reduce((sum, { bytes }) => sum + bytes, 0)
  const closeAll = (all: Decoded) => {
    // decode() never fails.
    for (const bitmap of all.values()) bitmap.then((it) => it?.close()).catch(() => {})
  }
  /** Ends the work ahead, and gives back what it had decoded. */
  const takeEarly = () => {
    job = null
    const taken = early
    early = new Map()
    return taken
  }

  /** Draws one page on a canvas, a picture at a time. */
  function* paintPage({ width, height }: Size, parts: readonly Part[], picture: ProjectDoc['picture']) {
    const sheet = canvasOf(width, height)
    const small = canvasOf(1, 1, true)
    const drawn: Drawn[] = []
    for (const { need, k, place, padding, part, width: w, height: h, bitmap } of parts) {
      // Drawn whole, so that every pixel is as it would be. What falls outside its room is clear.
      const [x, y] = [place.x + padding - part.x, place.y + padding - part.y]
      const around = paint(sheet, small, need, bitmap, x, y, w, h, picture === 'smooth')
      drawn.push({ need, k, x, y, w, h, part, around })
      yield
    }
    small.canvas.width = 0
    return { sheet, drawn }
  }
  /** Puts it on the graphics card. */
  const addPage = (
    { sheet, drawn }: { sheet: { canvas: HTMLCanvasElement }; drawn: readonly Drawn[] },
    picture: ProjectDoc['picture'],
    from: ReadonlyMap<AssetId, Blob>,
  ) => {
    const smooth = picture === 'smooth'
    const { width, height } = sheet.canvas
    const source = new CanvasSource({
      resource: sheet.canvas,
      autoGenerateMipmaps: smooth,
      magFilter: smooth ? 'linear' : 'nearest',
      minFilter: smooth ? 'linear' : 'nearest',
      mipmapFilter: 'nearest',
      autoGarbageCollect: false,
    })
    engine.renderer.texture.initSource(source)
    // It is on the graphics card now. The files are kept, so a lost context can be made good from them.
    sheet.canvas.width = 0
    const keys: string[] = []
    for (const { need, k, x, y, w, h, part, around } of drawn) {
      const [width, height] = [need.w / need.density, need.h / need.density]
      const covers = (box: Box) => ({
        x0: (box.x - around) * (width / w),
        y0: (box.y - around) * (height / h),
        x1: (box.x + box.w + around) * (width / w),
        y1: (box.y + box.h + around) * (height / h),
      })
      const frame = new Rectangle(
        x + part.x - around,
        y + part.y - around,
        part.w + 2 * around,
        part.h + 2 * around,
      )
      const piece = {
        ...{ texture: new Texture({ source, frame }), ...covers(part), width, height },
      }
      made.get(need.key)?.piece.texture.destroy()
      made.set(need.key, { piece, need, k, file: from.get(need.image) })
      for (const page of pages) page.keys = page.keys.filter((key) => key !== need.key)
      keys.push(need.key)
    }
    pages.push({ source, bytes: bytesOf([{ width, height }], smooth), keys })
  }
  /** Everything for one page, at once. */
  const makePage = (
    size: Size,
    parts: readonly Part[],
    picture: ProjectDoc['picture'],
    from: ReadonlyMap<AssetId, Blob>,
  ) => {
    const painting = paintPage(size, parts, picture)
    for (;;) {
      const { done, value } = painting.next()
      if (done) return addPage(value, picture, from)
    }
  }
  const partsOn = (
    page: number,
    needs: readonly Need[],
    { places, sizes }: { places: readonly Place[]; sizes: readonly OnPage[] },
    bitmaps: ReadonlyMap<AssetId, ImageBitmap | null>,
  ): Part[] =>
    needs.flatMap((need, i) => {
      const place = places[i]
      return place?.page === page
        ? [{ need, place, ...(sizes[i] as OnPage), bitmap: bitmaps.get(need.image) ?? null }]
        : []
    })

  /**
   * The work ahead, in slices. A promise is waited for, and 'frame' leaves the rest to the next picture of the game, because giving a page
   * to the graphics card is the longest piece that cannot be cut.
   */
  function* slicesOf(index: ProjectIndex, scenes: readonly SceneId[], scale: number): Generator<Slice, void> {
    const { picture } = index.project
    const mine = files
    for (const scene of scenes) {
      const all = [...picturesOf(index, scene).values()]
      const needs = all.filter((need) => isRead(index, need) && !isFresh(need))
      if (needs.length === 0) continue
      const [bitmaps, boxes] = [new Map<AssetId, ImageBitmap | null>(), new Map<string, Box>()]
      const images = [...byImage(needs)]
      for (let i = 0; i < images.length; i += TOGETHER) {
        const some = images.slice(i, i + TOGETHER)
        yield Promise.all(
          some.map(async ([image]) => {
            const coming = early.get(image) ?? decode(mine.get(image))
            early.set(image, coming)
            bitmaps.set(image, await coming)
          }),
        )
        for (const [, frames] of some) {
          if (picture === 'smooth') trim(frames as Need[], bitmaps, boxes, mine)
          yield
        }
      }
      const sizes = needs.map((need) => sizeOn(need, scaleFor(need, picture, scale), picture, boxes))
      yield
      const { places, pages: found } = packPages(roomsOf(sizes))
      yield
      // One that would not fit even alone gets smaller pictures when it comes.
      if (bytesOf(found, picture === 'smooth') <= BUDGET) {
        for (const [page, size] of found.entries()) {
          if (kept() + bytesOf([size], picture === 'smooth') > BUDGET) return closeEarly()
          const painted = yield* paintPage(size, partsOn(page, needs, { places, sizes }, bitmaps), picture)
          yield 'frame'
          addPage(painted, picture, mine)
          yield 'frame'
        }
      }
      closeEarly()
    }
  }
  const closeEarly = () => {
    closeAll(early)
    early = new Map()
  }

  const store: PictureStore = {
    ahead(nextIndex, scenes, scale) {
      closeAll(takeEarly())
      if (nextIndex.project === index?.project && scenes.length > 0)
        job = { slices: slicesOf(nextIndex, scenes, scale), waits: false }
    },
    work() {
      const now = performance.now()
      const since = now - worked
      worked = now
      if (!job || job.waits || engine.isLost()) return
      const until = now + Math.min(SLICE.most, Math.max(SLICE.least, since * SLICE.part))
      do {
        const mine = job
        const { done, value } = mine.slices.next()
        if (done) {
          job = null
          return
        }
        if (value === 'frame') return
        if (value) {
          mine.waits = true
          const goOn = () => {
            mine.waits = false
          }
          value.then(goOn, goOn)
          return
        }
      } while (performance.now() < until)
    },
    setFiles(next, nextNames, edges) {
      // The work ahead goes on with the old ones no longer. The next picture of the game asks for it again.
      closeAll(takeEarly())
      files = next
      names = nextNames
      for (const [file, boxes] of edges ?? []) if (!trims.has(file)) trims.set(file, boxes)
    },
    async prepare(nextIndex, scene, scale, soon = []) {
      const mine = ++turn
      const taken = takeEarly()
      const from = files
      const { picture } = nextIndex.project
      const replaced = index?.project.picture !== picture
      if (index?.project !== nextIndex.project || here !== scene) also = new Set()
      index = nextIndex
      here = scene
      lacks = false
      const doc = nextIndex.scenes.get(scene)
      expected = new Set(doc ? [...looksUsed(nextIndex, doc).values()].flatMap((all) => [...all]) : [])
      const wanted = picturesOf(nextIndex, scene, also)
      // Pages with something this scene needs stay. The rest go first, to make room.
      const fits = (need: Need) => {
        const old = made.get(need.key)
        return old && !replaced && isFresh(need) && old.k >= scaleFor(need, picture, scale)
      }
      const later = new Map(soon.flatMap((id) => [...picturesOf(nextIndex, id)]))
      const isLater = (key: string) => {
        const need = later.get(key)
        return need && fits(need)
      }
      const isWanted = ({ keys }: Page) => keys.some((key) => wanted.has(key))
      const keep = pages.filter((page) => isWanted(page) || page.keys.every(isLater))
      // An edit that changes no picture must leave everything as it is, or the Stage would build its floor again.
      if (keep.length < pages.length) {
        free(pages.filter((page) => !keep.includes(page)))
        pages = keep
        moved()
      }
      const known = [...wanted.values()].filter((need) => isRead(nextIndex, need))
      let needs = known.filter((need) => !fits(need))
      if (needs.length === 0) {
        closeAll(taken)
        return []
      }
      const ks = (list: readonly Need[]) => list.map((need) => scaleFor(need, picture, scale))
      const bitmaps = new Map<AssetId, ImageBitmap | null>()
      const boxes = new Map<string, Box>()
      const finish = () => {
        for (const bitmap of bitmaps.values()) bitmap?.close()
        closeAll(taken)
      }
      /** Gives back whether to go on. */
      const read = async (list: readonly Need[]) => {
        const images = [...new Set(list.map(({ image }) => image))].filter((image) => !bitmaps.has(image))
        await Promise.all(
          images.map(async (image) => {
            const coming = taken.get(image) ?? decode(from.get(image))
            taken.delete(image)
            bitmaps.set(image, await coming)
          }),
        )
        if (mine !== turn || engine.isLost()) {
          finish()
          return false
        }
        if (picture === 'smooth') trim(list, bitmaps, boxes, from)
        return true
      }
      if (!(await read(needs))) return null
      const plan = (more: number) => fitBudget(needs, ks(needs), { picture, more, boxes })
      const all = ks(needs)
      const full = packPages(
        needs.map((need, i) => {
          const { part, padding } = sizeOn(need, all[i] as number, picture, boxes)
          return { width: part.w, height: part.h, padding }
        }),
      )
      const isTight = () => kept() + bytesOf(full.pages, picture === 'smooth') > BUDGET
      if (isTight() && !pages.every(isWanted)) {
        // What was made ahead gives way.
        free(pages.filter((page) => !isWanted(page)))
        pages = pages.filter(isWanted)
        moved()
      }
      let packed = plan(kept())
      let old: Page[] = []
      if (kept() > 0 && isTight()) {
        // What stayed leaves too little room, so everything is packed afresh.
        old = pages
        needs = known
        if (!(await read(needs))) return null
        packed = plan(0)
      }

      free(old)
      pages = pages.filter((page) => !old.includes(page))
      for (const [page, size] of packed.pages.entries())
        makePage(size, partsOn(page, needs, packed, bitmaps), picture, from)
      free(pages.filter(({ keys }) => keys.length === 0))
      pages = pages.filter(({ keys }) => keys.length > 0)
      finish()
      moved()
      return [...bitmaps].flatMap(([image, bitmap]) => (bitmap ? [] : [image]))
    },
    isTooSmall(scale) {
      const picture = index?.project.picture
      if (picture !== 'smooth') return false
      return [...made.values()].some(({ need, k }) => k < scaleFor(need, picture, scale) * 0.75)
    },
    frame(frame, density) {
      let piece: Piece | null | undefined = known.get(frame)
      if (piece === undefined) {
        piece = made.get(keyOf('frame', frame, density))?.piece ?? null
        // It may still come: pages are added while a scene plays.
        if (piece) known.set(frame, piece)
      }
      return piece
    },
    missed(look) {
      if (expected.has(look) || also.has(look)) return
      also.add(look)
      lacks = true
    },
    get lacks() {
      return lacks
    },
    tile(tileset, tile, how) {
      let mine = tiles.get(tileset)
      if (!mine) {
        mine = new Map()
        tiles.set(tileset, mine)
      }
      const name = `${how}${tile}`
      let piece: Piece | null | undefined = mine.get(name)
      if (piece === undefined) {
        const wide = index?.assets.get(tileset.image)?.width ?? tileset.tileWidth
        const frame = tileFrame(tileset, tile, wide)
        piece = (frame && made.get(keyOf(how, frame, tileset.density ?? 1))?.piece) ?? null
        if (piece) mine.set(name, piece)
      }
      return piece
    },
    get version() {
      return version
    },
    get bytes() {
      return pages.reduce((sum, page) => sum + page.bytes, 0)
    },
    get pages() {
      return pages.length
    },
    forget() {
      turn++
      closeAll(takeEarly())
      free(pages)
      pages = []
      made = new Map()
      moved()
    },
    destroy() {
      store.forget()
    },
  }
  return store
}

/** Draws one picture on its page. Gives back how many pixels round it belong to its texture. */
function paint(
  sheet: Sheet,
  small: Sheet,
  need: Need,
  bitmap: ImageBitmap | null,
  x: number,
  y: number,
  w: number,
  h: number,
  smooth: boolean,
): number {
  const each = w / (need.w / need.density) // page pixels for each unit
  const draw = ({ pen }: Sheet, x: number, y: number) => {
    if (!bitmap) return paintMissing(pen, x, y, w, h, 8 * each)
    pen.imageSmoothingEnabled = w < need.w || (need.density !== 1 && w !== need.w)
    pen.imageSmoothingQuality = 'high'
    pen.drawImage(bitmap, need.x, need.y, need.w, need.h, x, y, w, h)
  }
  if (need.kind === 'tile' || (need.kind === 'ground' && smooth)) {
    // By itself, and then on its page at once: a browser may copy a whole page for each part of it that is drawn on or read from it.
    const p = TILE_PADDING
    Object.assign(small.canvas, { width: w + 2 * p, height: h + 2 * p }) // This clears it too.
    draw(small, p, p)
    let around = 0
    if (need.kind === 'tile') repeatEdges(small, p, p, w, h)
    else if (isWholeDiamond(small.pen, p, p, w, h, 3 * Math.max(1, w / need.w))) {
      const by = Math.min(p - CLEAR, GROWN * each)
      small.pen.globalCompositeOperation = 'destination-over'
      for (const [dx, dy] of [
        [-by, 0],
        [by, 0],
        [0, -by],
        [0, by],
      ] as const)
        draw(small, p + dx, p + dy)
      around = Math.ceil(by) + CLEAR
    } else around = CLEAR
    sheet.pen.drawImage(small.canvas, x - p, y - p)
    return around
  }
  draw(sheet, x, y)
  return smooth ? CLEAR : 0
}
