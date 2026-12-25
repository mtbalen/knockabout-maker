/**
 * A small canvas as a PNG, at once. `toBlob` may wait a second for the browser to be idle, and longer on a busy
 * computer. For a large picture that wait is better than holding up the page.
 */
export function pngOf(canvas: HTMLCanvasElement): Uint8Array<ArrayBuffer> {
  const text = atob(canvas.toDataURL('image/png').split(',')[1] ?? '')
  const bytes = new Uint8Array(text.length)
  for (let i = 0; i < text.length; i++) bytes[i] = text.charCodeAt(i)
  return bytes
}
