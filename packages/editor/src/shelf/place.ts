// The Shelf opens where it was left, with what was used last on top. Only this browser knows.

interface Place {
  /** Of which game. Another one begins at the top. */
  game: string
  theme: string | null
  group: string | null
  top: number
}
let left: Place | null = null
export const placeIn = (game: string): Place =>
  left?.game === game ? left : { game, theme: null, group: null, top: 0 }
export const leaveAt = (place: Place) => {
  left = place
}

const KEY = 'knockabout-shelf-last'
const MOST = 9
/** The keys of the pieces that were used last, the latest first. */
export function usedLast(): string[] {
  try {
    const kept: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]')
    return Array.isArray(kept) ? kept.map(String).slice(0, MOST) : []
  } catch {
    return []
  }
}
export function noteUse(key: string): void {
  try {
    localStorage.setItem(
      KEY,
      JSON.stringify([key, ...usedLast().filter((each) => each !== key)].slice(0, MOST)),
    )
  } catch {
    // Without a place to keep it, there is no row of the last ones.
  }
}
