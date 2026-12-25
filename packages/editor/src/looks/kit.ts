// What the maker draws with: tools, thickness and colours. Kept while the page is open, never in the project.
import { createLocal } from '../shell/ui/index.ts'

export type Tool = 'brush' | 'fill' | 'eraser' | 'line' | 'box' | 'circle' | 'select' | 'pick'
export type Thickness = 'thin' | 'middle' | 'thick'
/** Of a box or a circle: full with a dark line round it, only a line, or full of one colour. */
export type Inside = 'outlined' | 'line' | 'full'
export const kit = createLocal<{
  tool: Tool
  thickness: Thickness
  /** Null: nobody has chosen, so it goes by the way of drawing. */
  inside: Inside | null
  /** Draws on both sides of the middle. */
  both: boolean
  /** What a new drawing begins with: on, until the maker turns it off in one. */
  bothAtFirst: boolean
  /** Null: nobody has chosen, so it goes by the tool. */
  colour: string | null
}>({
  tool: 'brush',
  thickness: 'middle',
  inside: null,
  both: false,
  bothAtFirst: true,
  colour: null,
})
type Kit = ReturnType<typeof kit.get>

/** The dark line round everything in our art. */
export const OUTLINE = '#1c1626'
const FIRST_COLOUR = '#f9cb4b'
/** Smooth shapes come out as our own pictures are made: full, with the dark line. */
export const insideOf = ({ inside }: Pick<Kit, 'inside'>, hard: boolean): Inside =>
  inside ?? (hard ? 'line' : 'outlined')
/** Lines begin dark. What is to be full begins in a colour, or the first head would be a black blob. */
export const colourOf = (state: Pick<Kit, 'colour' | 'tool' | 'inside'>, hard: boolean): string => {
  const shape = state.tool === 'box' || state.tool === 'circle'
  const full = state.tool === 'fill' || (shape && insideOf(state, hard) !== 'line')
  return state.colour ?? (full ? FIRST_COLOUR : OUTLINE)
}

/** In units of the game for smooth drawings. The middle one is the outline of our own pictures. */
const SMOOTH = { thin: 1.25, middle: 2.5, thick: 7 }
const PIXELS = { thin: 1, middle: 2, thick: 4 }
/** In pixels of the picture. */
export const thickOf = (thickness: Thickness, density: number, hard: boolean): number =>
  hard ? PIXELS[thickness] : SMOOTH[thickness] * density

/** From the palette of our art (tools/render/src/palette.mjs on its branch): a dark, a middle and a light one of each. */
const ROWS: readonly [name: string, dark: string, middle: string, light: string][] = [
  ['Ink', '#1c1626', '#4a4c62', '#a0a8ba'],
  ['White', '#d6dde4', '#fff7de', '#ffffff'],
  ['Red', '#a6393d', '#d46046', '#f0976a'],
  ['Pink', '#a3456f', '#d96f92', '#f39fb1'],
  ['Orange', '#c25c30', '#e58a45', '#f8bd78'],
  ['Yellow', '#e59d31', '#f9cb4b', '#fff0a0'],
  ['Green', '#1a5557', '#45a983', '#92d6a0'],
  ['Grass', '#3f6b45', '#629656', '#8ab884'],
  ['Blue', '#46598c', '#6b90bd', '#c2e2ee'],
  ['Violet', '#4b3880', '#967dd0', '#c5b2ee'],
  ['Brown', '#5f3739', '#ad7550', '#cf9f6a'],
  ['Skin', '#8d5545', '#cf9264', '#f2be92'],
]
export const PALETTE: readonly { name: string; colour: string }[] = ROWS.flatMap(
  ([name, dark, middle, light]) => [
    { name: `${name}, dark`, colour: dark },
    { name, colour: middle },
    { name: `${name}, light`, colour: light },
  ],
)
