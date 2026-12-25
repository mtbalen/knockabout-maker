// Shortcuts: spec 04 section 11. A pane says which keys it answers to; the shell listens once for the whole page.
import { createContext, useContext, useEffect, useRef } from 'react'

export type Pane = 'things' | 'stage' | 'details' | 'rulebook' | 'play'
export interface Shortcut {
  /**
   * `n`, `shift+d`, `mod+z` (Ctrl, or Cmd on a Mac), `alt+up`, `pageup`, `delete`, or two in a row: `g t`. For a sign
   * such as `?` or `!`, give the sign itself, without shift.
   */
  keys: string
  /** For the Finder: "Duplicate". */
  words: string
  /** Return false to let the key go on to the browser. */
  run(event: KeyboardEvent): unknown
}
export interface ShortcutRegistry {
  /** `null`: works in every pane. Later ones win. */
  add(pane: Pane | null, list: () => readonly Shortcut[]): () => void
  /** Those that work in a pane now, its own first. */
  forPane(pane: Pane | null): readonly Shortcut[]
}
const MAC = typeof navigator !== 'undefined' && /Mac|iP(hone|ad)/.test(navigator.platform)
const SIGNS: Record<string, string> = {
  arrowup: 'up',
  arrowdown: 'down',
  arrowleft: 'left',
  arrowright: 'right',
  backspace: 'delete',
  escape: 'esc',
  ' ': 'space',
}

/** The name of a key press, in the form a Shortcut uses. */
export function keyName(
  event: Pick<KeyboardEvent, 'key' | 'shiftKey' | 'altKey' | 'ctrlKey' | 'metaKey'>,
): string {
  const low = event.key.toLowerCase()
  const key = SIGNS[low] ?? low
  // Shift is part of how a sign is typed, and differs between keyboards.
  const sign = key.length === 1 && !/[a-z0-9]/.test(key)
  return [
    (MAC ? event.metaKey : event.ctrlKey) && 'mod',
    (MAC ? event.ctrlKey : event.metaKey) && 'other',
    event.altKey && 'alt',
    event.shiftKey && !sign && 'shift',
    key,
  ]
    .filter(Boolean)
    .join('+')
}

/** Is the user typing? Then single keys belong to the field. */
export function isTyping(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  if (target.isContentEditable || target.tagName === 'TEXTAREA') return true
  return (
    target instanceof HTMLInputElement &&
    !['checkbox', 'radio', 'button', 'range', 'color'].includes(target.type)
  )
}

export const ShortcutContext = createContext<ShortcutRegistry | null>(null)

/** Adds shortcuts for as long as the component is there. The pane is the closest element with `data-pane`. */
export function useShortcuts(pane: Pane | null, list: readonly Shortcut[]): void {
  const registry = useContext(ShortcutContext)
  const latest = useRef(list)
  latest.current = list
  useEffect(() => registry?.add(pane, () => latest.current), [registry, pane])
}

const SHOWN: Record<string, string> = {
  mod: MAC ? '⌘' : 'Ctrl',
  other: MAC ? 'Ctrl' : 'Meta',
  alt: MAC ? '⌥' : 'Alt',
  shift: MAC ? '⇧' : 'Shift',
  up: '↑',
  down: '↓',
  left: '←',
  right: '→',
  delete: 'Del',
  pageup: 'Page Up',
  pagedown: 'Page Down',
  enter: 'Enter',
  esc: 'Esc',
  space: 'Space',
}
const shown = (key: string) => SHOWN[key] ?? (key.length === 1 ? key.toUpperCase() : key)
/** How a shortcut is written: "⌘ Z". */
export const keyWords = (keys: string): string => keys.split(/[ +]/).map(shown).join(' ')

export function Keys({ keys }: { keys: string }) {
  let at = 0
  return (
    <span className="keys">
      {keys.split(/[ +]/).map((key) => (
        <kbd key={`${key}${at++}`}>{shown(key)}</kbd>
      ))}
    </span>
  )
}
