// Reading a stranger's zip. The directory is checked whole before anything is unpacked, and nothing is
// unpacked past the size it claims. A zip can say one thing in its directory and another beside the data, and
// readers that disagree about which to believe are how bad files slip through. So the two must agree.
import { Inflate } from 'fflate'
import { crc32 } from './crc.ts'
import { Refusal } from './words.ts'

export interface ZipEntry {
  name: string
  size: number
  crc: number
  /** 0 is stored, 8 is deflated. */
  method: number
  /** Where its data starts and ends in the file. */
  start: number
  end: number
}
export interface ZipLimits {
  zipBytes: number
  totalBytes: number
  entries: number
}

const LOCAL = 30
const CENTRAL = 46
const END = 22
const FULL16 = 0xffff
const FULL32 = 0xffffffff
/** Bits 1 and 2 say how hard it was squeezed, 3 that sizes follow the data, 11 that the name is UTF-8. */
const KNOWN_FLAGS = 0b1000_0000_1110
const SIZES_FOLLOW = 0b1000
/** Encrypted, strongly encrypted, and a hidden directory. */
const LOCKED_FLAGS = 0x0001 | 0x0040 | 0x2000
const AES = 99

const damaged = (detail: string): never => {
  throw new Refusal('damaged', detail)
}
const unsafe = (detail: string): never => {
  throw new Refusal('unsafe', detail)
}

/** Plain ASCII and relative. `..` is refused below. */
const PLAIN = /^[A-Za-z0-9._-]+(?:\/[A-Za-z0-9._-]+)*\/?$/
const MAX_NAME = 240 // as itch.io
function checkName(name: string): void {
  const parts = name.split('/')
  if (name.length > MAX_NAME || !PLAIN.test(name) || parts.includes('..') || parts.includes('.'))
    unsafe(`the name ${JSON.stringify(name.slice(0, 80))}`)
}
export const isFolder = (name: string): boolean => name.endsWith('/')

/** Old zips hold no more than this at a time, and we never need more. */
function refuseZip64(file: Uint8Array, view: DataView, start: number, end: number): void {
  for (let at = start; at < end; ) {
    if (at + 4 > end) damaged('an extra field is cut short')
    if (view.getUint16(at, true) === 0x0001) damaged('zip64')
    at += 4 + view.getUint16(at + 2, true)
    if (at > end || at > file.length) damaged('an extra field is cut short')
  }
}
const nameAt = (file: Uint8Array, start: number, length: number) =>
  String.fromCharCode(...file.subarray(start, start + length))

/** Every entry, folders included. Throws a Refusal for anything odd. */
export function readDirectory(file: Uint8Array, limits: ZipLimits): ZipEntry[] {
  if (file.length > limits.zipBytes) throw new Refusal('too-big', `the zip is ${file.length} bytes`)
  const view = new DataView(file.buffer, file.byteOffset, file.length)
  if (file.length < END || view.getUint16(0, true) !== 0x4b50) throw new Refusal('not-ours', 'not a zip')
  const last = file.length - END
  // It must be the very end: nothing after it, and no comment to hide a second one in.
  if (view.getUint32(last, true) !== 0x06054b50) damaged('no end record: cut short, or something follows it')
  const count = view.getUint16(last + 10, true)
  const directory = view.getUint32(last + 16, true)
  if (count === FULL16 || directory === FULL32) damaged('zip64')
  if (view.getUint32(last + 4, true) !== 0 || view.getUint16(last + 8, true) !== count)
    damaged('several disks')
  if (view.getUint16(last + 20, true) !== 0) damaged('the end record has a comment')
  if (directory + view.getUint32(last + 12, true) !== last) damaged('the directory is not where it should be')
  if (count > limits.entries) throw new Refusal('too-big', `${count} entries`)

  const entries: ZipEntry[] = []
  const names = new Set<string>()
  const used: { from: number; to: number }[] = []
  let total = 0
  let at = directory
  for (let i = 0; i < count; i++) {
    if (at + CENTRAL > last || view.getUint32(at, true) !== 0x02014b50) damaged(`entry ${i} has no header`)
    const flags = view.getUint16(at + 8, true)
    const method = view.getUint16(at + 10, true)
    const crc = view.getUint32(at + 16, true)
    const packed = view.getUint32(at + 20, true)
    const size = view.getUint32(at + 24, true)
    const nameLength = view.getUint16(at + 28, true)
    const extraLength = view.getUint16(at + 30, true)
    const next = at + CENTRAL + nameLength + extraLength + view.getUint16(at + 32, true)
    const unixType = (view.getUint32(at + 38, true) >>> 28) & 0xf
    const local = view.getUint32(at + 42, true)
    if (next > last) damaged(`entry ${i} is cut short`)
    if (flags & LOCKED_FLAGS || method === AES) throw new Refusal('locked', `entry ${i} is encrypted`)
    if (flags & ~KNOWN_FLAGS) damaged(`entry ${i} has flags ${flags}`)
    if (method !== 0 && method !== 8) damaged(`entry ${i} has method ${method}`)
    if (packed === FULL32 || size === FULL32 || local === FULL32) damaged('zip64')
    if (view.getUint16(at + 34, true) !== 0) damaged('several disks')
    refuseZip64(file, view, at + CENTRAL + nameLength, at + CENTRAL + nameLength + extraLength)

    const name = nameAt(file, at + CENTRAL, nameLength)
    checkName(name)
    // 8 is a file and 4 a folder; 10 is a link, and the rest are devices.
    if (unixType !== 0 && unixType !== 8 && unixType !== 4) unsafe(`${name} is a link or a device`)
    const plain = name.toLowerCase().replace(/\/$/, '')
    if (names.has(plain)) unsafe(`${name} is there twice`)
    names.add(plain)
    if (isFolder(name) && size !== 0) unsafe(`the folder ${name} holds data`)
    if (method === 0 && size !== packed) damaged(`${name} is stored but has two sizes`)
    total += size
    if (total > limits.totalBytes) throw new Refusal('too-big', 'too much inside')

    if (local + LOCAL > directory || view.getUint32(local, true) !== 0x04034b50)
      damaged(`${name} has no local header`)
    const localName = view.getUint16(local + 26, true)
    const start = local + LOCAL + localName + view.getUint16(local + 28, true)
    const end = start + packed
    if (end > directory) damaged(`${name} runs past the directory`)
    if (nameAt(file, local + LOCAL, localName) !== name) unsafe(`${name} has two names`)
    const localFlags = view.getUint16(local + 6, true)
    if (localFlags !== flags || view.getUint16(local + 8, true) !== method)
      unsafe(`${name} has two descriptions`)
    const same = (offset: number, value: number) => {
      const found = view.getUint32(local + offset, true)
      return found === value || (found === 0 && (flags & SIZES_FOLLOW) !== 0)
    }
    if (!same(14, crc) || !same(18, packed) || !same(22, size)) unsafe(`${name} has two sizes`)
    used.push({ from: local, to: end })
    entries.push({ name, size, crc, method, start, end })
    at = next
  }
  if (at !== last) damaged('something is left over after the directory')
  used.sort((a, b) => a.from - b.from)
  // A zip with something in front of it is also some other kind of file.
  if (used.length > 0 && used[0]?.from !== 0) unsafe('something comes before the first entry')
  for (let i = 1; i < used.length; i++) {
    if ((used[i - 1]?.to as number) > (used[i]?.from as number)) unsafe('two entries share data')
  }
  return entries
}

/** Deflate can grow a thousandfold, so feeding it 8 KB at a time goes at most about 8 MB too far. */
const PIECE = 8 * 1024
/**
 * Real data gives something at least every 64 KB, the largest block that fflate holds back. After its end the
 * stream gives nothing, and fflate copies all it has been fed again each time, which would take hours.
 */
const MAX_IDLE = 16

/** The bytes of one entry, always a copy. Throws a Refusal if they are not exactly what the zip promised. */
export function unpack(file: Uint8Array, entry: ZipEntry): Uint8Array<ArrayBuffer> {
  const packed = file.subarray(entry.start, entry.end)
  const out = entry.method === 0 ? packed.slice() : inflate(packed, entry)
  if (crc32(out) !== entry.crc) damaged(`${entry.name} has the wrong checksum`)
  return out as Uint8Array<ArrayBuffer>
}
function inflate(packed: Uint8Array, { name, size }: ZipEntry): Uint8Array {
  const out = new Uint8Array(size)
  let filled = 0
  let idle = 0
  const stream = new Inflate((piece) => {
    if (filled + piece.length > size) damaged(`${name} is larger than it says`)
    idle = piece.length > 0 ? 0 : idle + 1
    if (idle > MAX_IDLE) damaged(`${name} goes on after its end`)
    out.set(piece, filled)
    filled += piece.length
  })
  try {
    for (let at = 0; at < packed.length || at === 0; at += PIECE)
      stream.push(packed.subarray(at, at + PIECE), at + PIECE >= packed.length)
  } catch (error) {
    if (error instanceof Refusal) throw error
    damaged(`${name} cannot be unpacked: ${String(error)}`)
  }
  if (filled !== size) damaged(`${name} is smaller than it says`)
  return out
}
