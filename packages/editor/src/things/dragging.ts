// Dragging a Thing from the strip to the Stage. The two are in different panes, so they meet here.
import type { Thing } from '@knockabout/model'

type Drop = (thing: Thing, event: MouseEvent) => boolean
const places = new Set<Drop>()
export const chosenThing = {
  onDrop(place: Drop) {
    places.add(place)
    return () => {
      places.delete(place)
    }
  },
  drop: (thing: Thing, event: MouseEvent) => [...places].some((place) => place(thing, event)),
}
const FAR = 5

/** For `onPointerDown` of a portrait. A press that does not move stays a click. */
export function startDragging(thing: Thing, event: { pointerId: number; clientX: number; clientY: number }) {
  const { clientX, clientY, pointerId } = event
  let ghost: HTMLElement | null = null
  const picture = document.querySelector(`[data-thing="${thing.id}"] .portrait`)
  const move = (at: PointerEvent) => {
    if (at.pointerId !== pointerId) return
    if (!ghost && Math.hypot(at.clientX - clientX, at.clientY - clientY) < FAR) return
    if (!ghost) {
      ghost = document.createElement('div')
      ghost.className = 'carried'
      if (picture) ghost.append(picture.cloneNode(true))
      document.body.append(ghost)
    }
    ghost.style.translate = `${at.clientX}px ${at.clientY}px`
  }
  const stop = () => {
    ghost?.remove()
    for (const [type, run] of listeners) removeEventListener(type, run as EventListener, true)
  }
  const up = (at: PointerEvent) => {
    if (at.pointerId !== pointerId) return
    const carried = ghost !== null
    stop()
    if (carried) chosenThing.drop(thing, at)
  }
  const key = (press: KeyboardEvent) => {
    if (press.key !== 'Escape' || !ghost) return
    press.stopPropagation()
    stop()
  }
  const listeners = [
    ['pointermove', move],
    ['pointerup', up],
    ['pointercancel', stop],
    ['keydown', key],
  ] as const
  for (const [type, run] of listeners) addEventListener(type, run as EventListener, true)
}
