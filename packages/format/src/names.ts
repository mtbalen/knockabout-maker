// What may be inside a zip, by name.

/** The types of 06 section 5, by extension. The first bytes must agree: see media.ts. */
export const MEDIA_TYPES = {
  png: 'image',
  webp: 'image',
  wav: 'audio',
  mp3: 'audio',
  ttf: 'font',
  otf: 'font',
  woff: 'font',
  woff2: 'font',
} as const
export type Extension = keyof typeof MEDIA_TYPES

const ASSET = /^assets\/([0-9a-f]{64})\.([a-z0-9]{1,5})$/

export function assetName(name: string): { sha256: string; extension: Extension } | null {
  const [, sha256 = '', extension = ''] = ASSET.exec(name) ?? []
  return Object.hasOwn(MEDIA_TYPES, extension) ? { sha256, extension: extension as Extension } : null
}
