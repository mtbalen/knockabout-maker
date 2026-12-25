import { deflateSync } from 'fflate'
import { crc32 } from './crc.ts'
import { toBytes } from './platform.ts'

export interface NewEntry {
  name: string // ASCII only
  bytes: Uint8Array
}
/** Already compressed, so trying again gains nothing. */
const PACKED = /\.(?:png|webp|mp3|woff2?)$/
const LOCAL = 30
const CENTRAL = 46
const END = 22
/** 1 January 1980, the zero of zip dates. A real time would make every saved file different. */
const DATE = 0x0021

/** The same entries in the same order always give the same bytes. */
export function writeZip(entries: readonly NewEntry[]): Uint8Array<ArrayBuffer> {
  const parts = entries.map(({ name, bytes }) => {
    const deflated = PACKED.test(name) ? bytes : deflateSync(bytes, { level: 6 })
    const smaller = deflated.length < bytes.length
    return {
      name: toBytes(name),
      data: smaller ? deflated : bytes,
      method: smaller ? 8 : 0,
      size: bytes.length,
      crc: crc32(bytes),
    }
  })
  const total = parts.reduce(
    (sum, { name, data }) => sum + LOCAL + CENTRAL + 2 * name.length + data.length,
    END,
  )
  const file = new Uint8Array(total)
  const view = new DataView(file.buffer)
  /** The 26 bytes that both kinds of header share, starting with the version needed. */
  const shared = (at: number, { name, data, method, size, crc }: (typeof parts)[number]) => {
    view.setUint16(at, 20, true)
    view.setUint16(at + 4, method, true)
    view.setUint16(at + 8, DATE, true)
    view.setUint32(at + 10, crc, true)
    view.setUint32(at + 14, data.length, true)
    view.setUint32(at + 18, size, true)
    view.setUint16(at + 22, name.length, true)
  }
  let at = 0
  const starts = parts.map((part) => {
    const start = at
    view.setUint32(at, 0x04034b50, true)
    shared(at + 4, part)
    file.set(part.name, at + LOCAL)
    file.set(part.data, at + LOCAL + part.name.length)
    at += LOCAL + part.name.length + part.data.length
    return start
  })
  const directory = at
  parts.forEach((part, i) => {
    view.setUint32(at, 0x02014b50, true)
    view.setUint16(at + 4, 20, true)
    shared(at + 6, part)
    view.setUint32(at + 42, starts[i] as number, true)
    file.set(part.name, at + CENTRAL)
    at += CENTRAL + part.name.length
  })
  view.setUint32(at, 0x06054b50, true)
  view.setUint16(at + 8, parts.length, true)
  view.setUint16(at + 10, parts.length, true)
  view.setUint32(at + 12, at - directory, true)
  view.setUint32(at + 16, directory, true)
  return file
}
