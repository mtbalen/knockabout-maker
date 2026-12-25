// A font made by code: 1,000 units to the em, where H is a block 500 wide and 700 high, and nothing else is drawn.
const EM = 1000
const [WIDE, HIGH] = [500, 700]
type Part = [bytes: 1 | 2 | 4, value: number]
const pack = (...parts: Part[]): Uint8Array => {
  const out: number[] = []
  for (const [bytes, value] of parts)
    for (let i = bytes - 1; i >= 0; i--)
      out.push(Math.floor((value < 0 ? value + 2 ** (bytes * 8) : value) / 2 ** (8 * i)) & 255)
  return new Uint8Array(out)
}
const shorts = (...values: number[]) => pack(...values.map((value): Part => [2, value]))
const join = (parts: Uint8Array[]) => {
  const out = new Uint8Array(parts.reduce((sum, { length }) => sum + length, 0))
  let at = 0
  for (const part of parts) {
    out.set(part, at)
    at += part.length
  }
  return out
}
const padded = (part: Uint8Array) => join([part, new Uint8Array((4 - (part.length % 4)) % 4)])

export function blockFont(): Blob {
  const glyph = padded(
    join([
      shorts(1, 0, 0, WIDE, HIGH, 3, 0), // One outline of four points, inside this box.
      pack([1, 1], [1, 1], [1, 1], [1, 1]), // All on the curve, with two bytes for each number.
      shorts(0, 0, WIDE, 0, 0, HIGH, 0, -HIGH),
    ]),
  )
  const letters = 'Block'
  const name = new Uint8Array([...letters].flatMap((c) => [0, c.charCodeAt(0)]))
  const names = [1, 2, 4, 6]
  const tables: Record<string, Uint8Array> = {
    'OS/2': join([
      shorts(4, WIDE, 400, 5, 0, 650, 700, 0, 140, 650, 700, 0, 480, 50, 250, 0),
      new Uint8Array(10),
      pack([4, 1], [4, 0], [4, 0], [4, 0], [4, 0x54455354]),
      shorts(0x40, 0x48, 0x48, 800, -200, 0, 800, 200),
      pack([4, 1], [4, 0]),
      shorts(HIGH, HIGH, 0, 32, 0),
    ]),
    // H is letter 1. The table must end with 0xffff.
    cmap: join([
      shorts(0, 1, 3, 1),
      pack([4, 12]),
      shorts(4, 32, 0, 4, 4, 1, 0, 0x48, 0xffff, 0, 0x48, 0xffff, 1 - 0x48, 1, 0, 0),
    ]),
    glyf: glyph,
    head: join([
      pack(
        [4, 0x10000],
        [4, 0x10000],
        [4, 0],
        [4, 0x5f0f3cf5],
        [2, 3],
        [2, EM],
        [4, 0],
        [4, 0],
        [4, 0],
        [4, 0],
      ),
      shorts(0, 0, WIDE, HIGH, 0, 8, 2, 1, 0),
    ]),
    hhea: join([pack([4, 0x10000]), shorts(800, -200, 0, WIDE, 0, 0, WIDE, 1, 0, 0, 0, 0, 0, 0, 0, 2)]),
    hmtx: shorts(WIDE, 0, WIDE, 0),
    loca: pack([4, 0], [4, 0], [4, glyph.length]),
    maxp: join([pack([4, 0x10000]), shorts(2, 4, 1, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0)]),
    name: join([
      shorts(0, names.length, 6 + 12 * names.length),
      ...names.map((id) => shorts(3, 1, 0x409, id, name.length, 0)),
      name,
    ]),
    post: pack([4, 0x30000], [4, 0], [2, -100], [2, 50], [4, 0], [4, 0], [4, 0], [4, 0], [4, 0]),
  }
  const sum = (table: Uint8Array) => {
    const all = padded(table)
    let total = 0
    for (let i = 0; i < all.length; i += 4) total = (total + new DataView(all.buffer).getUint32(i)) % 2 ** 32
    return total
  }
  const list = Object.entries(tables)
  let at = 12 + 16 * list.length
  const rows = list.map(([tag, table]) => {
    const row = join([new TextEncoder().encode(tag), pack([4, sum(table)], [4, at], [4, table.length])])
    at += padded(table).length
    return row
  })
  const start = join([pack([4, 0x10000]), shorts(list.length, 128, 3, list.length * 16 - 128)])
  return new Blob([join([start, ...rows, ...list.map(([, table]) => padded(table))])])
}
