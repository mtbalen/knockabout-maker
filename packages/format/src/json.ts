import { toBytes, toText } from './platform.ts'
import { Refusal } from './words.ts'

/** 06 section 5. */
export const MAX_DEPTH = 64

/**
 * JSON with the keys of every object in code unit order, so equal values always give equal text. Unlike
 * JSON.stringify it keeps -0, and stops at a number JSON cannot hold instead of writing null.
 */
export function stringify(value: unknown, depth = 0): string {
  if (depth > MAX_DEPTH + 1) throw new Refusal('cannot-save', 'nested too deep, or in a circle')
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new Refusal('cannot-save', `the number ${value}`)
    return Object.is(value, -0) ? '-0' : String(value)
  }
  if (typeof value === 'string' || typeof value === 'boolean' || value === null) return JSON.stringify(value)
  if (Array.isArray(value)) return `[${value.map((item) => stringify(item, depth + 1)).join(',')}]`
  if (typeof value !== 'object') throw new Refusal('cannot-save', `a ${typeof value}`)
  const fields = value as Record<string, unknown>
  const parts = Object.keys(fields)
    .filter((key) => fields[key] !== undefined)
    .sort()
    .map((key) => `${JSON.stringify(key)}:${stringify(fields[key], depth + 1)}`)
  return `{${parts.join(',')}}`
}
export const jsonBytes = (value: unknown): Uint8Array<ArrayBuffer> => toBytes(stringify(value))

/**
 * Ours. A list of ten million zeros takes 20 KB in a zip and 20 MB as text, but C1 then remembers a complaint
 * about each and runs out of memory. The largest project we can imagine has a few hundred thousand values.
 */
export const MAX_VALUES = 1_000_000

const QUOTE = 0x22
const BACKSLASH = 0x5c
const COMMA = 0x2c
/** Counts brackets and commas before parsing, because the parser itself builds everything it is given. */
function checkShape(bytes: Uint8Array, name: string): void {
  let depth = 0
  let values = 0
  let inText = false
  for (let i = 0; i < bytes.length; i++) {
    const byte = bytes[i]
    if (inText) {
      if (byte === BACKSLASH) i++
      else if (byte === QUOTE) inText = false
    } else if (byte === QUOTE) inText = true
    else if (byte === COMMA) values++
    else if (byte === 0x5b || byte === 0x7b) {
      values++
      if (++depth > MAX_DEPTH) throw new Refusal('too-big', `${name} is nested too deep`)
    } else if (byte === 0x5d || byte === 0x7d) depth--
    if (values > MAX_VALUES) throw new Refusal('too-big', `${name} holds too many values`)
  }
}

/** UTF-8 bytes to text that is safe to parse. */
export function jsonText(bytes: Uint8Array, name: string): string {
  checkShape(bytes, name)
  try {
    return toText(bytes)
  } catch {
    throw new Refusal('damaged', `${name} is not UTF-8`)
  }
}

const FORBIDDEN = new Set(['__proto__', 'constructor', 'prototype'])
const hasForbiddenKey = (value: unknown): boolean =>
  typeof value === 'object' &&
  value !== null &&
  ((!Array.isArray(value) && Object.keys(value).some((key) => FORBIDDEN.has(key))) ||
    Object.values(value).some(hasForbiddenKey))

/** For our small files. project.json goes through the model's `readProject` instead. */
export function parseObject(bytes: Uint8Array, name: string): Record<string, unknown> {
  let json: unknown
  try {
    json = JSON.parse(jsonText(bytes, name))
  } catch (error) {
    if (error instanceof Refusal) throw error
    throw new Refusal('damaged', `${name} is not JSON`)
  }
  if (typeof json !== 'object' || json === null || Array.isArray(json))
    throw new Refusal('damaged', `${name} is not an object`)
  if (hasForbiddenKey(json)) throw new Refusal('unsafe', `${name} holds a forbidden key`)
  return json as Record<string, unknown>
}
