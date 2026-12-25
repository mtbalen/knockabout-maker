// Larger or smaller paper, for all the frames of a Look at once. The drawing stays in the middle.
import type { Asset, Frame, SceneView } from '@knockabout/model'
import type { Bench } from '../state/index.ts'
import { lookOf, resizeLook, type Spot } from './commands.ts'
import { strokesKept } from './desk.ts'
import { followOn, guessFor, recordOf } from './guess.ts'
import { onPaper } from './paper.ts'
import { pngOf } from './png.ts'
import type { Raster } from './raster.ts'
import { keyOf, type Rasters } from './rasters.ts'

/** `width` and `height` in units of the game. False: a frame could not be read, and nothing has changed. */
export async function resizeAll(
  {
    bench,
    rasters,
    keep,
  }: { bench: Bench; rasters: Rasters; keep(bytes: Uint8Array<ArrayBuffer>): Promise<string> },
  { look: id }: Pick<Spot, 'look'>,
  size: { width: number; height: number },
  view: SceneView,
  /** This frame has been drawn on the new paper already. */
  drawn?: { at: Spot; raster: Raster },
): Promise<boolean> {
  await strokesKept()
  const { committed } = bench.project.get()
  const look = lookOf(committed, id)
  if (!look) return false
  const density = look.density ?? 1
  const [width, height] = [Math.round(size.width * density), Math.round(size.height * density)]
  const pictures: { facing: number; frame: number; to: Frame; asset: Asset }[] = []
  let set: Parameters<typeof resizeLook.run>[1]['set'] | null = null
  for (const [facing, strip] of look.facings.entries()) {
    if (!strip || !('frames' in strip)) continue
    for (const [frame, old] of strip.frames.entries()) {
      const before = await rasters.read(committed, old)
      if (!before) return false
      const isDrawn = drawn && drawn.at.facing === facing && drawn.at.frame === frame
      const after = isDrawn ? drawn.raster : onPaper(before, width, height)
      const bytes = await pngOf(after)
      const from = committed.assets.find((each) => each.id === old.image)
      const asset = recordOf({ sha: await keep(bytes), bytes: bytes.length, width, height }, from, {
        ...{ name: look.name, author: committed.author },
      })
      const to: Frame = { image: asset.id, x: 0, y: 0, w: width, h: height }
      rasters.set(keyOf({ assets: [asset] }, to) as string, after)
      pictures.push({ facing, frame, to, asset })
      // The place on the drawing stays, so its place on the paper moves.
      set ??= {
        anchor: {
          x: look.anchor.x + Math.floor((width - before.width) / 2) / density,
          y: look.anchor.y + Math.floor((height - before.height) / 2) / density,
        },
        ...followOn(look, guessFor(before, density, view), guessFor(after, density, view)),
      }
    }
  }
  // Something else was done meanwhile: this was worked out from what is no longer there.
  if (!set || bench.project.get().committed !== committed) return false
  bench.project.run(resizeLook, { look: id, pictures, set })
  return true
}
