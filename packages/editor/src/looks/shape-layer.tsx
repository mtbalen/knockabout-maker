// The shape a Look touches with, and its anchor, over the drawing: drag them, or use the arrows.
import { type PointerEvent, useRef, useState } from 'react'
import { movedPart, type Part, type Touch } from './shape.ts'

export interface Sight {
  zoom: number
  left: number
  top: number
}
const NAMES: Record<Part, string> = {
  whole: 'The shape it touches with',
  nw: 'Top left corner of the shape',
  ne: 'Top right corner of the shape',
  sw: 'Bottom left corner of the shape',
  se: 'Bottom right corner of the shape',
  round: 'Edge of the round shape',
  anchor: 'Anchor: the point that is its place in the game',
}
const ARROWS: Record<string, readonly [number, number]> = {
  ...{ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] },
}

export function ShapeLayer(props: {
  look: Touch
  sight: Sight
  density: number
  /** In an isometric scene the shape lies on the ground, so only the anchor is on the drawing. */
  ground: boolean
  onChange(set: Touch): void
}) {
  const { look, sight, density, ground, onChange } = props
  const [draft, setDraft] = useState<Touch | null>(null)
  const drag = useRef<{ part: Part; x: number; y: number } | null>(null)
  const scale = sight.zoom * density
  const { shape, anchor } = draft ?? look
  const [ax, ay] = [sight.left + anchor.x * scale, sight.top + anchor.y * scale]
  const steps = (event: PointerEvent): [number, number] => {
    const from = drag.current
    return from
      ? [Math.round((event.clientX - from.x) / scale), Math.round((event.clientY - from.y) / scale)]
      : [0, 0]
  }
  const handle = (
    part: Part,
    style: { left: number; top: number; width?: number; height?: number },
    extra = '',
  ) => (
    <button
      key={part}
      type="button"
      className={`look-handle ${part} ${extra}`}
      aria-label={NAMES[part]}
      style={style}
      onPointerDown={(event) => {
        event.currentTarget.setPointerCapture(event.pointerId)
        drag.current = { part, x: event.clientX, y: event.clientY }
      }}
      onPointerMove={(event) => {
        if (drag.current) setDraft(movedPart(look, part, ...steps(event)))
      }}
      onPointerUp={(event) => {
        const [dx, dy] = steps(event)
        drag.current = null
        setDraft(null)
        if (dx || dy) onChange(movedPart(look, part, dx, dy))
      }}
      onPointerCancel={() => {
        drag.current = null
        setDraft(null)
      }}
      onKeyDown={(event) => {
        const way = ARROWS[event.key]
        if (!way) return
        event.preventDefault()
        const far = event.shiftKey ? 8 : 1
        onChange(movedPart(look, part, way[0] * far, way[1] * far))
      }}
    />
  )
  const box =
    shape.kind === 'box'
      ? {
          left: ax + shape.x * scale,
          top: ay + shape.y * scale,
          width: shape.w * scale,
          height: shape.h * scale,
        }
      : shape.kind === 'circle'
        ? {
            ...{ left: ax + (shape.x - shape.r) * scale, top: ay + (shape.y - shape.r) * scale },
            ...{ width: 2 * shape.r * scale, height: 2 * shape.r * scale },
          }
        : null
  return (
    <div className="look-shape">
      {box && !ground && (
        <>
          {handle('whole', box, shape.kind)}
          {shape.kind === 'circle'
            ? handle('round', { left: box.left + box.width, top: box.top + box.height / 2 })
            : [
                handle('nw', { left: box.left, top: box.top }),
                handle('ne', { left: box.left + box.width, top: box.top }),
                handle('sw', { left: box.left, top: box.top + box.height }),
                handle('se', { left: box.left + box.width, top: box.top + box.height }),
              ]}
        </>
      )}
      {handle('anchor', { left: ax, top: ay })}
    </div>
  )
}
