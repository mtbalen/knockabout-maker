// Spec 07 section 1. Released numbers are frozen: a better Hit gets a new id.
import type { Juice } from '../document.ts'

export type JuicePreset = Juice['preset']
export type JuiceStrength = Juice['strength']
export type JuiceSquash = NonNullable<NonNullable<Juice['parts']>['squash']>
export interface JuicePresetSpec {
  preset: JuicePreset
  name: string
  /** Pixels in a view 360 px high. */
  shake: { pixels: number; seconds: number } | null
  squash: JuiceSquash
  flash: { seconds: number } | null
  burst: { preset: string; count: number }
  /** The Shelf sound the editor copies into the project. A project's own juice names an asset instead. */
  sound: 'knock' | 'chime' | 'whoosh' | 'boom' | 'fanfare'
}

/** At strength 3. */
export const JUICE_PRESETS: Readonly<Record<JuicePreset, JuicePresetSpec>> = {
  hit: {
    preset: 'hit',
    name: 'Hit',
    shake: { pixels: 3, seconds: 0.12 },
    squash: { percent: 20, seconds: 0.15, first: 'flat' },
    flash: { seconds: 0.1 },
    burst: { preset: 'spark', count: 6 },
    sound: 'knock',
  },
  pickup: {
    preset: 'pickup',
    name: 'Pickup',
    shake: null,
    squash: { percent: 20, seconds: 0.15, first: 'tall' },
    flash: null,
    burst: { preset: 'stars', count: 5 },
    sound: 'chime',
  },
  jump: {
    preset: 'jump',
    name: 'Jump',
    shake: null,
    squash: { percent: 20, seconds: 0.2, first: 'tall' },
    flash: null,
    burst: { preset: 'dust', count: 4 },
    sound: 'whoosh',
  },
  explosion: {
    preset: 'explosion',
    name: 'Explosion',
    shake: { pixels: 8, seconds: 0.35 },
    squash: { percent: 30, seconds: 0.15, first: 'flat' },
    flash: { seconds: 0.1 },
    burst: { preset: 'puff', count: 24 },
    sound: 'boom',
  },
  win: {
    preset: 'win',
    name: 'Win',
    shake: null,
    squash: { percent: 25, seconds: 0.6, first: 'tall' },
    flash: null,
    burst: { preset: 'confetti', count: 40 },
    sound: 'fanfare',
  },
}
export const JUICE_PRESET_IDS = Object.keys(JUICE_PRESETS) as JuicePreset[]

/** Multiplies shake, squash and burst count. Timing never changes. */
export const JUICE_STRENGTH: Readonly<Record<JuiceStrength, number>> = { 1: 0.4, 2: 0.7, 3: 1, 4: 1.4, 5: 2 }
export const JUICE_WORDS: Readonly<Record<JuiceStrength, string>> = {
  1: 'faint',
  2: 'light',
  3: '',
  4: 'big',
  5: 'huge',
}
/** Percent. Likewise from 60 at strength 3, but never above 100. */
export function juiceVolume(strength: JuiceStrength): number {
  return Math.min(100, Math.round(60 * JUICE_STRENGTH[strength]))
}

/** Saturated red flashes are the most dangerous to people with photosensitive epilepsy, so they are never shown. */
export function isSaturatedRed(colour: string): boolean {
  const [r, g, b] = [1, 3, 5].map((at) => Number.parseInt(colour.slice(at, at + 2), 16)) as [
    number,
    number,
    number,
  ]
  return r > 0 && r / (r + g + b) >= 0.8
}
/** The juice as it may be played: without a flash that is not safe. The document keeps what the maker chose. */
export function safeJuice(juice: Juice): Juice {
  const flash = juice.parts?.flash
  return flash && isSaturatedRed(flash.colour) ? { ...juice, parts: { ...juice.parts, flash: null } } : juice
}
