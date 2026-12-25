/**
 * Esc while something is held by the pointer, wherever the focus is: Safari gives a pressed button none. The caller
 * stops listening when it lets go.
 */
export function onEscape(run: () => void): () => void {
  const key = (event: KeyboardEvent) => {
    if (event.key !== 'Escape') return
    event.preventDefault()
    event.stopPropagation()
    run()
  }
  addEventListener('keydown', key, true)
  return () => removeEventListener('keydown', key, true)
}
