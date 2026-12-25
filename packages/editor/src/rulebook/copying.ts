// The clipboard. Menus copy as well as keys, so what a menu copied is put there by the browser's own copy event, which
// is the only way that works everywhere without asking for permission.
import { CLIP_TYPE, type Clip, readClip } from './clipboard.ts'

/** The last thing copied here, for "Paste" in a menu, which may not read the clipboard. */
let last: Clip | null = null
/** What it says, for a browser that keeps only words. */
let lastWords = ''
export const lastClip = (): Clip | null => last

export function putClip(event: ClipboardEvent, clip: Clip, words: string): void {
  last = clip
  lastWords = words
  event.clipboardData?.setData(CLIP_TYPE, JSON.stringify(clip))
  event.clipboardData?.setData('text/plain', words)
  event.preventDefault()
}
export function copyClip(clip: Clip | null, words: string): void {
  if (!clip) return
  last = clip
  const put = (event: ClipboardEvent) => {
    putClip(event, clip, words)
    event.stopImmediatePropagation()
  }
  document.addEventListener('copy', put, { capture: true, once: true })
  document.execCommand('copy')
  document.removeEventListener('copy', put, { capture: true })
}
/** What was pasted. Firefox on Linux may drop our own type and keep the words. If those are what was copied here last, it is that. */
export function takeClip(event: ClipboardEvent): Clip | null {
  const data = event.clipboardData
  const own = data?.getData(CLIP_TYPE)
  if (own) return readClip(own)
  return lastWords !== '' && data?.getData('text/plain').trim() === lastWords.trim() ? last : null
}
