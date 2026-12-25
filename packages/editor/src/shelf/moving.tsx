// The piece that is pointed at, or has the keyboard's place, moves in the list.
import { useEffect, useRef, useState } from 'react'
import type { Entry } from './entries.ts'
import { contentsOf } from './fetch.ts'
import { pathOf } from './library.ts'
import type { Placed } from './make.ts'
import { canDo, frameAt, turnsOf } from './moves.ts'

/** So long it has to be pointed at: who only passes over the list fetches nothing. */
const REST = 250
/** Of the still picture: an arm that swings out is still seen. */
const ROOM = 1.5
const isStill = () => matchMedia('(prefers-reduced-motion: reduce)').matches

export interface Pointed {
  entry: Entry
  item: Placed | null
}
/** `pointAt(null)`: at nothing any more. */
export function usePointed(): [Pointed | null, (entry: Entry | null) => void] {
  const [pointed, setPointed] = useState<Pointed | null>(null)
  const [at, setAt] = useState<Entry | null>(null)
  useEffect(() => {
    if (!at) return setPointed(null)
    let isGone = false
    const timer = setTimeout(async () => {
      const { from } = at
      // Without the internet the still picture says enough.
      const item =
        'set' in from
          ? await contentsOf(from.set.id).then(
              ({ items }) => items[from.n] ?? null,
              () => null,
            )
          : null
      if (!isGone) setPointed({ entry: at, item })
    }, REST)
    return () => {
      isGone = true
      clearTimeout(timer)
    }
  }, [at])
  return [pointed && pointed.entry === at ? pointed : null, setAt]
}
export const wordsFor = ({ entry, item }: Pointed) =>
  item ? canDo(item) : 'drawing' in entry.from ? `${entry.name}: a simple drawing.` : `${entry.name}.`

/** How the still picture was cut: the part of its first frame that is not clear. */
function solidPart(context: CanvasRenderingContext2D, w: number, h: number) {
  const { data } = context.getImageData(0, 0, w, h)
  let [left, top, right, bottom] = [w, h, -1, -1]
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++)
      if ((data[(y * w + x) * 4 + 3] ?? 0) > 0) {
        left = Math.min(left, x)
        right = Math.max(right, x)
        top = Math.min(top, y)
        bottom = y
      }
  return right < 0 ? { x: 0, y: 0, w, h } : { x: left, y: top, w: right - left + 1, h: bottom - top + 1 }
}

/** `cell`: how large the still one is, in pixels. */
export function Moving({ item, cell }: { item: Placed; cell: number }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const [file] = item.stored
    const context = canvas.current?.getContext('2d')
    const turns = item.thing ? turnsOf(item.thing) : []
    const [usual] = turns
    const [first] = usual?.frames ?? []
    if (!file || !context || !usual || !first || isStill()) return
    if (turns.length === 1 && usual.frames.length === 1) return
    const picture = new Image()
    let next = 0
    const begin = () => {
      const measure = document.createElement('canvas')
      ;[measure.width, measure.height] = [first.w, first.h]
      const pixels = measure.getContext('2d', { willReadFrequently: true })
      if (!pixels) return
      pixels.drawImage(picture, first.x, first.y, first.w, first.h, 0, 0, first.w, first.h)
      const part = solidPart(pixels, first.w, first.h)
      const scale = Math.min(1, (cell - 4) / Math.max(part.w, part.h))
      const side = cell * ROOM
      const start = performance.now()
      const draw = (now: number) => {
        const seen = frameAt(turns, Math.max(0, now - start) / 1000)
        if (seen) {
          const { turn, frame } = seen
          context.setTransform(1, 0, 0, 1, 0, 0)
          context.clearRect(0, 0, side, side)
          context.translate(side / 2, side / 2)
          if (turn.mirrored) context.scale(-1, 1)
          context.scale(scale, scale)
          // The middle of the still picture is the middle here, and all stand on the same spot.
          const x = usual.anchor.x - (part.x + part.w / 2) - turn.anchor.x
          const y = usual.anchor.y - (part.y + part.h / 2) - turn.anchor.y
          context.drawImage(picture, frame.x, frame.y, frame.w, frame.h, x, y, frame.w, frame.h)
          canvas.current?.setAttribute('data-moves', '')
        }
        next = requestAnimationFrame(draw)
      }
      next = requestAnimationFrame(draw)
    }
    picture.onload = begin
    picture.src = pathOf(file)
    return () => {
      cancelAnimationFrame(next)
      picture.onload = null
      // Its memory is free again: some are 4,000 pixels wide.
      picture.src = ''
    }
  }, [item, cell])
  return <canvas ref={canvas} className="sh-moving" width={cell * ROOM} height={cell * ROOM} aria-hidden />
}
