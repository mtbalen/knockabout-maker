/** Listeners that cannot break each other, or the edit that called them. */
export interface Signal<T> {
  add(listener: (value: T) => void): () => void
  /** In order, even if a listener causes another. */
  send(value: T): void
}

export function createSignal<T>(): Signal<T> {
  const listeners = new Set<{ call: (value: T) => void }>()
  const waiting: T[] = []
  let sending = false
  return {
    add(call) {
      const entry = { call }
      listeners.add(entry)
      return () => {
        listeners.delete(entry)
      }
    },
    send(value) {
      waiting.push(value)
      if (sending) return
      sending = true
      for (let next = waiting.shift(); next !== undefined; next = waiting.shift()) {
        for (const entry of [...listeners]) {
          try {
            entry.call(next)
          } catch (error) {
            // Report it as an uncaught error, without telling the caller that its edit failed.
            queueMicrotask(() => {
              throw error
            })
          }
        }
      }
      sending = false
    },
  }
}
