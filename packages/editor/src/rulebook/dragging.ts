// Dragging a row by its number. A line shows where it would go; nothing changes until it is let go.
import type { Id } from '@knockabout/model'
import { type PointerEvent as ReactPointerEvent, type RefObject, useCallback, useRef, useState } from 'react'
import type { Desk } from './desk.ts'
import type { RowPlace } from './rule-edits.ts'

interface Drop {
  to: RowPlace
  /** From the top of what scrolls, in pixels. */
  top: number
  inside: boolean
}
const FAR = 5
const EDGE = 40

export function dropAt(list: HTMLElement, y: number, id: Id, isSection: boolean): Drop | null {
  const box = list.getBoundingClientRect()
  const spots: Drop[] = []
  for (const row of list.querySelectorAll<HTMLElement>('[data-row]')) {
    const { parent = '', index = '0', row: rowId } = row.dataset
    const rect = row.getBoundingClientRect()
    const isHead = row.classList.contains('rb-section')
    const at = Number(index)
    const add = (to: RowPlace, edge: number) =>
      spots.push({ to, top: edge - box.top + list.scrollTop, inside: to.parent !== null })
    if (isSection && parent !== '') continue
    add({ parent: parent || null, index: at }, rect.top)
    if (isHead && !isSection) add({ parent: rowId ?? null, index: 0 }, rect.bottom)
    else if (isHead) {
      // After everything in it.
      const inner = [...list.querySelectorAll<HTMLElement>(`[data-parent="${rowId}"]`)].at(-1)
      add({ parent: null, index: at + 1 }, (inner ?? row).getBoundingClientRect().bottom)
    } else add({ parent: parent || null, index: at + 1 }, rect.bottom)
  }
  const best = spots.reduce<Drop | null>((near, spot) => {
    const reach = (each: Drop) => Math.abs(each.top - list.scrollTop + box.top - y)
    return near === null || reach(spot) < reach(near) ? spot : near
  }, null)
  return best && best.to.parent === id ? null : best
}

export function useRowDrag(list: RefObject<HTMLElement | null>, desk: Desk, isOn: boolean) {
  const [drop, setDrop] = useState<(Drop & { id: Id }) | null>(null)
  const dragged = useRef(false)
  const onPointerDown = useCallback(
    (event: ReactPointerEvent<HTMLElement>) => {
      dragged.current = false
      const grip = (event.target as Element).closest('[data-grip]')
      const row = grip?.closest<HTMLElement>('[data-row]')
      const id = row?.dataset.row
      if (!isOn || !id || !list.current || event.button !== 0) return
      const start = event.clientY
      const isSection = row.classList.contains('rb-section')
      let latest: Drop | null = null
      let y = start
      let timer = 0
      const show = () => {
        const box = list.current
        if (!box) return
        latest = dropAt(box, y, id, isSection)
        setDrop(latest && { ...latest, id })
      }
      /** Near an edge, the list goes on scrolling by itself. */
      const scroll = () => {
        const box = list.current
        if (box) {
          const { top, bottom } = box.getBoundingClientRect()
          const by = y < top + EDGE ? y - top - EDGE : y > bottom - EDGE ? y - bottom + EDGE : 0
          if (by !== 0) {
            box.scrollTop += by / 3
            show()
          }
        }
        timer = requestAnimationFrame(scroll)
      }
      const move = (next: PointerEvent) => {
        y = next.clientY
        if (!dragged.current) {
          if (Math.abs(y - start) < FAR) return
          dragged.current = true
          desk.finish(false)
          timer = requestAnimationFrame(scroll)
        }
        next.preventDefault()
        show()
      }
      const end = () => {
        cancelAnimationFrame(timer)
        window.removeEventListener('pointermove', move)
        window.removeEventListener('pointerup', up)
        window.removeEventListener('pointercancel', end)
        window.removeEventListener('keydown', key, true)
        setDrop(null)
      }
      const up = () => {
        end()
        if (dragged.current && latest) desk.moveTo(id, latest.to)
      }
      const key = (press: KeyboardEvent) => {
        if (press.key !== 'Escape') return
        press.stopPropagation()
        press.preventDefault()
        end()
      }
      window.addEventListener('pointermove', move)
      window.addEventListener('pointerup', up)
      window.addEventListener('pointercancel', end)
      window.addEventListener('keydown', key, true)
    },
    [desk, isOn, list],
  )
  /** The click that ends a drag opens nothing. */
  const onClickCapture = useCallback((event: { stopPropagation(): void; preventDefault(): void }) => {
    if (!dragged.current) return
    dragged.current = false
    event.stopPropagation()
    event.preventDefault()
  }, [])
  return { drop, handlers: { onPointerDown, onClickCapture } }
}
