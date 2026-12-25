// Text and numbers in formulas. Nothing here depends on the language of the device.
import { numberText, TEXT_LENGTH } from '../core/index.ts'

export const cut = (text: string): string => (text.length > TEXT_LENGTH ? text.slice(0, TEXT_LENGTH) : text)
/** "12", "-3.5". Anything else is 0. */
export function textNumber(text: string): number {
  const trimmed = text.trim()
  if (!/^-?[0-9]+(\.[0-9]+)?$/.test(trimmed)) return 0
  const n = Number(trimmed)
  return Number.isFinite(n) ? n + 0 : 0
}
/** Zeros in front, until the whole part has this many digits. */
export function pad(n: number, digits: number): string {
  const text = numberText(n)
  const [whole = '', part] = text.replace('-', '').split('.')
  const wanted = Math.max(0, Math.min(100, Math.floor(digits)))
  return `${text.startsWith('-') ? '-' : ''}${whole.padStart(wanted, '0')}${part ? `.${part}` : ''}`
}
/** A to Z only: full case rules can vary between browsers. */
export const upper = (text: string): string => text.replace(/[a-z]+/g, (part) => part.toUpperCase())
export const lower = (text: string): string => text.replace(/[A-Z]+/g, (part) => part.toLowerCase())
/** The first letter is 1. An emoji made of one code point counts as one letter, and is never cut in half. */
export function slice(text: string, start: number, count: number): string {
  const letters = Array.from(text)
  const from = Math.floor(start) - 1
  return letters.slice(Math.max(0, from), Math.max(0, from + Math.floor(count))).join('')
}
/** Halves away from zero. Places may be negative, for tens and hundreds. */
export function round(n: number, places: number): number {
  let by = 1
  const p = Math.max(-15, Math.min(15, Math.trunc(places)))
  for (let i = 0; i < Math.abs(p); i++) by *= 10
  const size = Math.abs(n)
  const scaled = p < 0 ? size / by : size * by
  if (!Number.isFinite(scaled) || scaled >= 4503599627370496) return n
  const near = Math.floor(scaled + 0.5)
  return Math.sign(n) * (p < 0 ? near * by : near / by)
}
