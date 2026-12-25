// This package compiles without the DOM library (06, section 1). These four things are in every browser, in
// workers and in Node, so their types are stated here.
interface Platform {
  TextEncoder: new () => { encode(text: string): Uint8Array<ArrayBuffer> }
  TextDecoder: new (label: string, options: { fatal: boolean }) => { decode(bytes: Uint8Array): string }
  crypto: { subtle: { digest(name: 'SHA-256', bytes: Uint8Array): Promise<ArrayBuffer> } }
}
const here = globalThis as unknown as Platform

export const toBytes = (text: string): Uint8Array<ArrayBuffer> => new here.TextEncoder().encode(text)

/** Throws if the bytes are not UTF-8. */
export const toText = (bytes: Uint8Array): string =>
  new here.TextDecoder('utf-8', { fatal: true }).decode(bytes)

/** SHA-256, as 64 lower-case hex digits. */
export async function sha256(bytes: Uint8Array): Promise<string> {
  const digest = new Uint8Array(await here.crypto.subtle.digest('SHA-256', bytes))
  return Array.from(digest, (byte) => byte.toString(16).padStart(2, '0')).join('')
}
