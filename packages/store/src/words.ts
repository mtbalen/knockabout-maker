// The only sentences about where the work is. None may say or suggest that a browser copy is saved or safe.
import type { BrowserCopy, FileState, SaveFileResult, Time } from './api.ts'

const MINUTE = 60_000

/**
 * For the top bar and for Home: "No file yet", "File: 25 min old", "File: up to date". Of a download we cannot know that it
 * arrived, and it is no file that we go on writing to: "Downloaded 10:12", then "Changed since the download".
 */
export function fileWords(file: FileState, now: Time, clock: (time: Time) => string): string {
  if (file.kind === 'none') return 'No file yet'
  if (file.how === 'sentToDownloads') {
    if (file.kind === 'behind') return 'Changed since the download'
    if (new Date(file.at).toDateString() === new Date(now).toDateString())
      return `Downloaded ${clock(file.at)}`
    const ago = Math.max(1, Math.round((now - file.at) / (24 * 60 * MINUTE)))
    return `Downloaded ${ago} ${ago === 1 ? 'day' : 'days'} ago`
  }
  if (file.kind === 'upToDate') return 'File: up to date'
  const minutes = Math.max(1, Math.floor((now - file.at) / MINUTE))
  const hours = Math.floor(minutes / 60)
  const days = Math.floor(hours / 24)
  if (days > 0) return `File: ${days} ${days === 1 ? 'day' : 'days'} old`
  if (hours > 0) return `File: ${hours} ${hours === 1 ? 'hour' : 'hours'} old`
  return `File: ${minutes} min old`
}

/** For the menu beside the file, and for the "Storage full" message. `clock` writes a time, such as 14:32. */
export function browserWords(copy: BrowserCopy, clock: (time: Time) => string): string {
  if (copy.kind === 'inBrowser')
    return `Last written to this browser at ${clock(copy.at)}. The browser may delete it.`
  if (copy.kind === 'writing') return 'Writing to this browser…'
  const why = {
    full: 'This browser has no room left.',
    unavailable: 'This browser is not storing your game.',
    openElsewhere: 'This game is now being edited in another tab.',
  }[copy.why]
  return `${why} Changes since ${clock(copy.since)} are not stored. Save a file now.`
}

export function saveWords(result: SaveFileResult): string {
  switch (result.kind) {
    case 'written':
      return `Saved to ${result.name}.`
    case 'sentToDownloads':
      return `Sent to your downloads as ${result.name}.`
    case 'cancelled':
      return 'No file was made.'
    case 'changedOutside':
      return `Something else has changed ${result.name}. Nothing has been written over it.`
    case 'failed':
      return `${result.name} could not be written. Your file has not been updated.`
  }
}
