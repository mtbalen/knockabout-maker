// "Kept in this browser as you work": said once for each project, when there is something to lose and no file. Pure, but for
// the clock.
import { createLocal, type Local } from './ui/local.ts'

/** Steps in Undo, so that a name of ten letters is one. */
const ENOUGH = 10
/** Somebody who draws for long makes few steps. */
const LONG = 5 * 60_000

export interface KeptNote extends Local<{ due: boolean }> {
  /** It was closed, or a file was saved. It does not come again. */
  done(): void
  stop(): void
}
export function createKeptNote(options: {
  steps(): number
  onCommit(listener: () => void): () => void
  /** It was said before. */
  said: boolean
  /** Remembers that. */
  say(): void
}): KeptNote {
  const { steps, onCommit, said, say } = options
  const note = createLocal({ due: false })
  let timer: ReturnType<typeof setTimeout> | undefined
  const stop = () => {
    clearTimeout(timer)
    off()
  }
  const show = () => {
    stop()
    note.set({ due: true })
  }
  const off = said
    ? () => {}
    : onCommit(() => {
        if (steps() >= ENOUGH) show()
        else timer ??= setTimeout(show, LONG)
      })
  return {
    ...note,
    done() {
      if (!note.get().due) return
      note.set({ due: false })
      say()
    },
    stop,
  }
}

/** Two short lines. The button stands between the two parts of the second. */
export const keptWords = (persistent: boolean | null) =>
  persistent === false
    ? {
        first: 'Kept here, but it may be deleted.',
        before: 'In a private window it will be. ',
        after: '',
      }
    : { first: 'Kept in this browser as you work.', before: '', after: ' to be safe.' }
