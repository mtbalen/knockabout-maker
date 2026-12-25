// Settings of this browser, not of a project. The store has no place for them, so they are in localStorage.
import { useSyncExternalStore } from 'react'

export interface Settings {
  theme: 'system' | 'light' | 'dark'
  /** Single keys, such as N and G then T. WCAG 2.1.4 asks that they can be turned off. */
  singleKeys: boolean
}
const KEY = 'knockabout-settings'
const FIRST: Settings = { theme: 'system', singleKeys: true }
const listeners = new Set<() => void>()
let now: Settings = read()

function read(): Settings {
  try {
    const found = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Settings>
    return {
      theme: found.theme === 'light' || found.theme === 'dark' ? found.theme : 'system',
      singleKeys: found.singleKeys !== false,
    }
  } catch {
    return FIRST
  }
}
export const settings = () => now
export function changeSettings(change: Partial<Settings>): void {
  now = { ...now, ...change }
  try {
    localStorage.setItem(KEY, JSON.stringify(now))
  } catch {
    // It holds until the page closes.
  }
  applyTheme()
  for (const listener of [...listeners]) listener()
}
export const useSettings = () =>
  useSyncExternalStore((listener) => {
    listeners.add(listener)
    return () => listeners.delete(listener)
  }, settings)

const dark = () => matchMedia('(prefers-color-scheme: dark)')
/** The system's choice is followed as it changes. */
export function applyTheme(): void {
  const is = now.theme === 'system' ? (dark().matches ? 'dark' : 'light') : now.theme
  document.documentElement.dataset.theme = is
}
export function followTheme(): void {
  applyTheme()
  dark().addEventListener('change', applyTheme)
}
