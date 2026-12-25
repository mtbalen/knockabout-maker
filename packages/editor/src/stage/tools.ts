// The tool in hand, and how the Stage is shown. It belongs to the open project's bench and is forgotten with it.
import type { TilesetId } from '@knockabout/model'
import { createLocal } from '../shell/ui/index.ts'
import { ONE_EMPTY, type Stamp } from './tiles.ts'

export type Tool = 'select' | 'brush' | 'rectangle' | 'fill' | 'eraser' | 'dropper' | 'stack' | 'takeOff'
export interface Tools {
  tool: Tool
  tileset: TilesetId | null
  stamp: Stamp
  snap: boolean
  /** Snap to halves of a tile, or to quarters. */
  parts: 1 | 2 | 4
  grid: boolean
  /** Where new Copies and blocks go in an isometric scene. */
  height: number
  lowWalls: boolean
  footprints: boolean
  showFading: boolean
  /** "Let blocks drop" when one below is taken off. */
  drop: boolean
}
const FIRST: Tools = {
  ...{ tool: 'select', tileset: null, stamp: { ...ONE_EMPTY, tiles: [1] }, snap: true, parts: 2, grid: true },
  ...{ height: 0, lowWalls: false, footprints: false, showFading: false, drop: false },
}
export const tools = createLocal<Tools>(FIRST)
export const resetTools = () => tools.set(FIRST)
export const isTileTool = (tool: Tool) => tool !== 'select'
export const isBlockTool = (tool: Tool) => tool === 'stack' || tool === 'takeOff'
