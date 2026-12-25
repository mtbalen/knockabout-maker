/** A point on the plane of a scene: the ground, in an isometric one. */
export interface GroundPoint {
  x: number
  y: number
}
/**
 * A point after projection. toScreen() gives it before the camera is applied: "on the picture". inView() turns
 * that into pixels from the view's top left, and fromView() goes back.
 */
export interface ScreenPoint {
  x: number
  y: number
}
export interface Rect {
  x0: number
  y0: number
  x1: number
  y1: number
}
/** A footprint and a height range. */
export interface Box extends Rect {
  z0: number
  z1: number
}
export interface ViewSize {
  width: number
  height: number
}
/** Where a game looks: the point of the picture at the centre of its view, and how close, in percent. 100 if left out. */
export interface Eye extends ScreenPoint {
  zoom?: number
}
/** x and y are the point on the picture at the centre of the view. */
export interface Camera extends ViewSize {
  x: number
  y: number
}
/** The part of the plane a view can show at height 0, as a rectangle. */
export type GroundArea = Rect

/** A block of cells: `column0` and `row0` are in it, `column1` and `row1` are not. */
export interface CellArea {
  column0: number
  row0: number
  column1: number
  row1: number
}

/** One block of a tile layer. */
export interface BlockItem extends DrawItem {
  kind: 'block'
  column: number
  row: number
  /** The height of its base. */
  at: number
}
export interface DrawItem {
  kind: 'copy' | 'block' | 'tile'
  /** Breaks ties. A Copy's Serial; on the Stage its place in `copies`, from 1. Blocks come before all Copies, so below 1. */
  order: number
  /** Place of its layer, back to front. */
  layer: number
  /**
   * 'ground' layers share one sorted space in an isometric scene. 'fixed' and 'backdrop' layers are flat in both views.
   * Items in one call to pickAt must share one space, because each space has its own origin.
   */
  space: 'ground' | 'fixed' | 'backdrop'
  /** Order within a layer, where things are drawn flat. */
  z: number
  /** The hit shape's box. Circles fill theirs from side to side. */
  box: Box
  /** 'none' is drawn but can never be picked. */
  shape: 'box' | 'circle' | 'none'
  /** Where its picture falls, on the picture. */
  picture: Rect
  /** A Copy on the scene's `fadeFor` list. Scenery that hides it fades, and it is never sorted as a flat ground mark. */
  keepInSight?: boolean
  /** Its layer has `liesOnGround`: with no height it is a mark on the ground, however high its picture rises. */
  liesOnGround?: boolean
  /** A shadow. On the ground it is drawn after everything else that lies there, whatever its layer. */
  shadow?: boolean
  /** This Copy may fade: it is Solid, and its Thing has no `neverFades`. Blocks always may. */
  mayFade?: boolean
}
