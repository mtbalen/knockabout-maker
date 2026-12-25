import { useSyncExternalStore } from 'react'

/** A little state shared by the parts of one folder. Never undone, never stored. */
export interface Local<T> {
  /** The same object until something changes. */
  get(): T
  set(change: Partial<T>): void
  subscribe(listener: () => void): () => void
}
export function createLocal<T extends object>(first: T): Local<T> {
  let now = first
  const listeners = new Set<() => void>()
  return {
    get: () => now,
    set(change) {
      const keys = Object.keys(change) as (keyof T)[]
      if (keys.every((key) => Object.is(now[key], change[key]))) return
      now = { ...now, ...change }
      for (const listener of [...listeners]) listener()
    },
    subscribe(listener) {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
  }
}
/** `select` must give the same object while nothing it needs has changed. */
export const useLocal = <T extends object, S>(local: Local<T>, select: (now: T) => S): S =>
  useSyncExternalStore(local.subscribe, () => select(local.get()))
