// What a game keeps between visits. A browser may refuse, above all for a file opened from a folder: then the game
// goes on, and its values last until it is closed.
import type { ProjectDoc } from '@knockabout/model'
import type { SavedValues } from '@knockabout/runtime'

/** As many letters as the editor keeps. */
const MOST = 1_000_000
export interface Saves {
  read(): SavedValues
  write(values: SavedValues): void
  /** Where the player stopped, as text of the runtime's: docs/decisions/go-on.md. */
  readonly moment: {
    read(): string | null
    /** One that cannot be kept takes an older one with it, so that nobody lands far back. */
    write(text: string): void
    forget(): void
  }
}
/** `storage` is a function because in some browsers even looking at it throws. */
export function makeSaves(
  project: ProjectDoc,
  storage: () => Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>,
): Saves {
  // Files opened from a folder share one storage in some browsers.
  const key = `knockabout:${project.id}`
  const momentKey = `${key}:moment`
  const put = (key: string, text: string): boolean => {
    try {
      if (text.length > MOST) return false
      storage().setItem(key, text)
      return true
    } catch {
      return false
    }
  }
  const moment: Saves['moment'] = {
    read() {
      try {
        return storage().getItem(momentKey)
      } catch {
        return null
      }
    },
    write(text) {
      if (!put(momentKey, text)) moment.forget()
    },
    forget() {
      try {
        storage().removeItem(momentKey)
      } catch {}
    },
  }
  return {
    moment,
    read() {
      try {
        const kept: unknown = JSON.parse(storage().getItem(key) ?? '{}')
        if (typeof kept !== 'object' || kept === null) return {}
        const types = { number: 'number', text: 'string', yesNo: 'boolean' } as const
        // Another file could have written there, so only this game's own values are taken, each of its own type.
        return Object.fromEntries(
          project.values.flatMap(({ id, type, saved }) => {
            const value = Object.hasOwn(kept, id) ? (kept as SavedValues)[id] : undefined
            const fits = typeof value === types[type] && (typeof value !== 'number' || Number.isFinite(value))
            return saved && value !== undefined && fits ? [[id, value]] : []
          }),
        )
      } catch {
        return {}
      }
    },
    write(values) {
      const text = JSON.stringify(values)
      if (put(key, text) || text.length > MOST) return
      // What the game saves on purpose comes first when there is no room for both.
      moment.forget()
      put(key, text)
    },
  }
}
