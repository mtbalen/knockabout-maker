// Where somebody stopped in the games they play from Home: docs/decisions/go-on.md. In localStorage beside the settings,
// because the page may close at any time and only that is written at once. The text is the player's own.
const KEY = 'knockabout-moment:'
/** Games. One can be half a million letters, and a browser gives five million to everything. */
const MOST = 4

export interface MomentKeeper {
  read(id: string): string | null
  /** Null forgets it. One that cannot be kept takes an older one with it, so that nobody lands far back. */
  write(id: string, text: string | null): void
}
/** `storage` is a function because in some browsers even looking at it throws. */
export function makeMoments(
  storage: () => Pick<Storage, 'getItem' | 'setItem' | 'removeItem' | 'key' | 'length'>,
): MomentKeeper {
  const forget = (key: string) => {
    try {
      storage().removeItem(key)
    } catch {}
  }
  const put = (key: string, text: string) => {
    try {
      storage().setItem(key, text)
      return true
    } catch {
      return false
    }
  }
  /** The keys of the others, newest first. */
  const others = (key: string): string[] => {
    const held = storage()
    const keys = Array.from({ length: held.length }, (_, i) => held.key(i))
    return keys
      .filter((each) => each !== null)
      .filter((each) => each.startsWith(KEY) && each !== key)
      .map((each) => ({ each, at: Number(/^\{"at":(\d+)/.exec(held.getItem(each) ?? '')?.[1] ?? 0) }))
      .sort((a, b) => b.at - a.at)
      .map(({ each }) => each)
  }
  return {
    read(id) {
      try {
        return storage().getItem(KEY + id)
      } catch {
        return null
      }
    },
    write(id, text) {
      const key = KEY + id
      if (text === null) return forget(key)
      try {
        const rest = others(key)
        for (const each of rest.splice(MOST - 1)) forget(each)
        // The oldest make room for the newest.
        while (!put(key, text)) {
          const oldest = rest.pop()
          if (oldest === undefined) return forget(key)
          forget(oldest)
        }
      } catch {}
    },
  }
}
export const moments = makeMoments(() => localStorage)
