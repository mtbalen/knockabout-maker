// Tile cells are base64 of unsigned 16-bit little-endian numbers. Written out here because
// this package is compiled without the DOM library and must not depend on a host.

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'
const CODES = new Map([...ALPHABET].map((letter, i) => [letter, i]))

/** Null if the text is not well-formed base64 or holds half a cell. */
export function decodeCells(text: string): Uint16Array | null {
  if (text.length % 4 !== 0) return null
  const padding = text.endsWith('==') ? 2 : text.endsWith('=') ? 1 : 0
  const length = (text.length / 4) * 3 - padding
  if (length % 2 !== 0) return null
  const bytes = new Uint8Array(length)
  let at = 0
  for (let i = 0; i < text.length; i += 4) {
    let word = 0
    for (let j = 0; j < 4; j++) {
      const letter = text[i + j] as string
      const code = letter === '=' && i + j >= text.length - padding ? 0 : CODES.get(letter)
      if (code === undefined) return null
      word = word * 64 + code
    }
    for (const byte of [(word >> 16) & 255, (word >> 8) & 255, word & 255])
      if (at < length) bytes[at++] = byte
  }
  const cells = new Uint16Array(length / 2)
  for (let i = 0; i < cells.length; i++)
    cells[i] = (bytes[2 * i] as number) + (bytes[2 * i + 1] as number) * 256
  return cells
}

export function encodeCells(cells: ArrayLike<number>): string {
  const bytes: number[] = []
  for (let i = 0; i < cells.length; i++)
    bytes.push((cells[i] as number) & 255, ((cells[i] as number) >> 8) & 255)
  let text = ''
  for (let i = 0; i < bytes.length; i += 3) {
    const left = bytes.length - i
    const word = ((bytes[i] as number) << 16) | ((bytes[i + 1] ?? 0) << 8) | (bytes[i + 2] ?? 0)
    text += ALPHABET[(word >> 18) & 63]
    text += ALPHABET[(word >> 12) & 63]
    text += left > 1 ? ALPHABET[(word >> 6) & 63] : '='
    text += left > 2 ? ALPHABET[word & 63] : '='
  }
  return text
}
