// The colour of new words. First by the background of the scene, and when they are placed by what they are placed on.
import type { ProjectDoc, Thing, ThingId } from '@knockabout/model'

const DARK = '#1d2b2a'
const LIGHT = '#ffffff'
/** Red, green, blue and alpha of each pixel, as a canvas gives them. */
export type Pixels = ArrayLike<number>

const linear = (part: number) => (part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4)
const LINEAR = Array.from({ length: 256 }, (_, n) => linear(n / 255))
/** How light a colour is, as WCAG measures it. */
const lightOf = (r: number, g: number, b: number) =>
  0.2126 * (LINEAR[r] ?? 0) + 0.7152 * (LINEAR[g] ?? 0) + 0.0722 * (LINEAR[b] ?? 0)
const lightOfHex = (colour: string) => {
  const [r = 0, g = 0, b = 0] = [1, 3, 5].map((at) => Number.parseInt(colour.slice(at, at + 2), 16))
  return lightOf(r, g, b)
}
const contrast = (a: number, b: number) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)

/** Light words on what is dark, and dark ones on what is light. */
export function inkOn(background: string): string {
  const light = lightOfHex(background)
  return contrast(light, lightOfHex(DARK)) > contrast(light, 1) ? DARK : LIGHT
}
/** On a picture, what counts is where the words are hardest to read, but for a tenth of it: a line or a star may be lost. */
export function inkOver(pixels: Pixels): string | null {
  const lights: number[] = []
  for (let at = 0; at + 3 < pixels.length; at += 4)
    if ((pixels[at + 3] ?? 0) > 0)
      lights.push(lightOf(pixels[at] ?? 0, pixels[at + 1] ?? 0, pixels[at + 2] ?? 0))
  if (lights.length === 0) return null
  const worst = (ink: string) => {
    const all = lights.map((light) => contrast(light, lightOfHex(ink))).sort((a, b) => a - b)
    return all[Math.floor(all.length / 10)] ?? 1
  }
  return worst(DARK) > worst(LIGHT) ? DARK : LIGHT
}

/** The colours that we chose and the maker has not seen on the Stage yet. */
const guesses = new Map<ThingId, string>()
export const guessInk = (thing: Thing) => {
  if (thing.text) guesses.set(thing.id, thing.text.colour)
  return thing
}
/** May the first place still choose its colour? Not once somebody chose one, and not when there are Copies of it. */
export const inkIsOpen = ({ scenes }: ProjectDoc, { id, text }: Thing): boolean =>
  text !== undefined &&
  guesses.get(id) === text.colour &&
  !scenes.some(({ copies }) => copies.some((copy) => copy.thing === id))
