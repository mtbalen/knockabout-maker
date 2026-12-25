// One listener for the whole page: spec 04 section 11.
import { type ReactNode, useEffect, useMemo } from 'react'
import { settings } from './settings.ts'
import {
  isTyping,
  keyName,
  type Pane,
  type Shortcut,
  ShortcutContext,
  type ShortcutRegistry,
} from './ui/index.ts'

type Entry = { pane: Pane | null; list: () => readonly Shortcut[] }
export function createRegistry(): ShortcutRegistry {
  const entries: Entry[] = []
  return {
    add(pane, list) {
      const entry = { pane, list }
      entries.push(entry)
      return () => {
        entries.splice(entries.indexOf(entry), 1)
      }
    },
    forPane(pane) {
      const later = [...entries].reverse()
      const own = pane ? later.filter((entry) => entry.pane === pane) : []
      return [...own, ...later.filter((entry) => entry.pane === null)].flatMap(({ list }) => [...list()])
    },
  }
}
export const paneOf = (target: EventTarget | null): Pane | null =>
  target instanceof Element
    ? ((target.closest<HTMLElement>('[data-pane]')?.dataset.pane as Pane) ?? null)
    : null

const SOON = 1200
/** Does this key work without Ctrl, Cmd or Alt, and is it a letter or sign? Those can be turned off. */
const isSingle = (keys: string) => /^(shift\+)?[^+\s]( |$)/.test(keys)

/**
 * A key press as it goes through the registry. For two keys in a row the time they were pressed counts,
 * not the time we get to them: a computer that is busy for a second would lose the second key.
 */
export function createKeyReader(registry: ShortcutRegistry) {
  let first: { key: string; at: number } | null = null
  return (event: KeyboardEvent): boolean => {
    const now = event.timeStamp
    if (event.defaultPrevented || event.isComposing) return false
    // When what had focus has gone, the bench gives focus back before we get here.
    const pane = paneOf(event.target) ?? paneOf(document.activeElement)
    const key = keyName(event)
    const typing = isTyping(event.target)
    const command = key.startsWith('mod+')
    // A field keeps its own keys, clipboard and undo included.
    if (typing && !(command && ['mod+s', 'mod+enter', 'mod+/'].includes(key))) return false
    // Inside a dialog or menu, only that is worked.
    if (event.target instanceof Element && event.target.closest('.popover, .dialog') && !command) return false
    const both = first && now - first.at < SOON ? `${first.key} ${key}` : null
    first = null
    const list = registry
      .forPane(pane)
      .filter(
        ({ keys }) =>
          (settings().singleKeys && pane !== null) ||
          !isSingle(keys) ||
          (keys === '?' && settings().singleKeys),
      )
    if (both) {
      const found = list.find(({ keys }) => keys === both)
      if (found) return found.run(event) !== false
    }
    for (const shortcut of list) if (shortcut.keys === key && shortcut.run(event) !== false) return true
    if (list.some(({ keys }) => keys.startsWith(`${key} `))) {
      first = { key, at: now }
      return true
    }
    return false
  }
}

export function Shortcuts({ children }: { children: ReactNode }) {
  const registry = useMemo(createRegistry, [])
  useEffect(() => {
    const read = createKeyReader(registry)
    const listen = (event: KeyboardEvent) => {
      if (read(event)) event.preventDefault()
    }
    document.addEventListener('keydown', listen)
    return () => document.removeEventListener('keydown', listen)
  }, [registry])
  return <ShortcutContext.Provider value={registry}>{children}</ShortcutContext.Provider>
}
