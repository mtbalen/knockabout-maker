// Part of a picture for `fill`. It narrows the texture instead of using a mask, so that everything
// still goes in one batch: spec 03 section 4, "Fill".
import type { Look } from '@knockabout/model'
import { Rectangle, Texture } from 'pixi.js'
import type { Piece } from './pictures.ts'

type Side = NonNullable<Look['fillFrom']>
const cuts = new WeakMap<Texture, Map<string, Piece | null>>()

/** Whole picture pixels. Above nothing, at least one row shows; below everything, at least one is left out. */
export function rowsFilled(all: number, share: number): number {
  if (!(share > 0)) return 0
  if (share >= 1) return all
  return Math.max(1, Math.min(all - 1, Math.round(all * share)))
}
function keep(piece: Piece, side: Side, pixels: number, all: number): Piece | null {
  const name = `${side}${pixels}`
  const { texture, x0, y0, x1, y1 } = piece
  let known = cuts.get(texture)
  if (!known) {
    known = new Map()
    cuts.set(texture, known)
  }
  const old = known.get(name)
  if (old !== undefined) return old
  const { frame, source } = texture
  const [kx, ky] = [frame.width / (x1 - x0), frame.height / (y1 - y0)]
  /** What is round the frame stays on the three sides that are not cut. */
  const cut = { x0, y0, x1, y1 }
  if (side === 'bottom') cut.y0 = Math.max(cut.y0, (all - pixels) / ky)
  if (side === 'top') cut.y1 = Math.min(cut.y1, pixels / ky)
  if (side === 'right') cut.x0 = Math.max(cut.x0, (all - pixels) / kx)
  if (side === 'left') cut.x1 = Math.min(cut.x1, pixels / kx)
  const [left, top] = [Math.round((cut.x0 - x0) * kx), Math.round((cut.y0 - y0) * ky)]
  const [w, h] = [Math.round((cut.x1 - cut.x0) * kx), Math.round((cut.y1 - cut.y0) * ky)]
  // The share may lie altogether in the clear edge that was left out.
  const made =
    w <= 0 || h <= 0
      ? null
      : {
          ...piece,
          ...cut,
          texture: new Texture({ source, frame: new Rectangle(frame.x + left, frame.y + top, w, h) }),
        }
  known.set(name, made)
  return made
}
/** The share of a picture that grows from one side. Null when there is nothing to draw. */
export function fillPiece(piece: Piece, side: Side, share: number): Piece | null {
  const { texture, x0, y0, x1, y1, width, height } = piece
  const upright = side === 'top' || side === 'bottom'
  const all = Math.round(
    upright ? (height * texture.frame.height) / (y1 - y0) : (width * texture.frame.width) / (x1 - x0),
  )
  const pixels = rowsFilled(all, share)
  return pixels === 0 ? null : pixels === all ? piece : keep(piece, side, pixels, all)
}
