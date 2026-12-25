// The strip beside a long scene: all of it, small, with what the Stage shows now. Press or drag in it to go there.
import type { Scene } from '@knockabout/model'
import { type KeyboardEvent, type PointerEvent, useEffect, useMemo, useRef } from 'react'
import { useLocal, useProject, useView } from '../shell/ui/index.ts'
import { alongOf, goAlong, halfSeen, opening, wayOfScene } from './along.ts'
import { isGround, layerOf, placed } from './geometry.ts'
import type { Hand } from './hand.ts'
import { onEscape } from './while-held.ts'

export function AlongStrip({ hand, scene }: { hand: Hand; scene: Scene }) {
  useView((view) => view.cameras)
  const size = useLocal(hand.state, (now) => now.size)
  const project = useProject((now) => now.project)
  const way = wayOfScene(scene)
  const flat = scene.view.kind === 'flat'
  const tall = flat && way.axis === 'y'
  // In an isometric scene the ground's y goes down and to the left, so its far end is on the left.
  const turned = !flat && way.axis === 'y'
  const track = useRef<HTMLDivElement>(null)
  /** `middle`: from the middle of what is seen to where it was taken. */
  const grip = useRef<{ middle: number; deaf(): void } | null>(null)
  const letGo = () => {
    grip.current?.deaf()
    grip.current = null
  }
  useEffect(() => () => grip.current?.deaf(), [])

  const camera = hand.camera()
  const middle = alongOf(scene, camera)
  const half = halfSeen(scene, camera.zoom, size)
  const from = Math.min(way.long, Math.max(0, middle - half))
  const to = Math.max(0, Math.min(way.long, middle + half))
  const go = (along: number) => hand.look(goAlong(scene, hand.camera(), hand.state.get().size, along))
  // While all of it is seen, there is nowhere to go but closer.
  const whole = half * 2 >= way.long
  const close = (along: number) => hand.look(opening(project, scene, size, along))

  const marks = useMemo(() => {
    const things = new Map(project.things.map((thing) => [thing.id, thing]))
    return scene.copies.flatMap((copy) => {
      if (!isGround(layerOf(scene, copy))) return []
      const { frame, box } = placed(project, scene, copy, things.get(copy.thing))
      const { x0, y0, x1, y1 } = flat ? frame : box
      const [a, b, c, d] = way.axis === 'x' ? [x0, x1, y0, y1] : [y0, y1, x0, x1]
      const start = turned ? way.long - b : a
      const [x, y, w, h] = tall ? [c, start, d - c, b - a] : [start, c, b - a, d - c]
      return [{ id: copy.id, x, y, w, h }]
    })
  }, [project, scene, flat, turned, tall, way.axis, way.long])

  const at = (event: PointerEvent) => {
    const box = track.current?.getBoundingClientRect()
    if (!box) return 0
    const part = tall ? (event.clientY - box.top) / box.height : (event.clientX - box.left) / box.width
    return (turned ? 1 - part : part) * way.long
  }
  const keys = (event: KeyboardEvent) => {
    if (event.ctrlKey || event.metaKey || event.altKey) return
    const seen = half * 2
    const onward = turned ? -1 : 1
    const steps: Record<string, number> = {
      ...{ ArrowRight: seen / 8, ArrowDown: seen / 8, ArrowLeft: -seen / 8, ArrowUp: -seen / 8 },
      ...{ PageDown: seen * 0.8, PageUp: -seen * 0.8, End: way.long * 2, Home: -way.long * 2 },
    }
    const step = steps[event.key]
    if (step === undefined) return
    // The Stage's own arrows move what is selected.
    event.preventDefault()
    event.stopPropagation()
    if (whole) return close(middle + step * onward)
    go(middle + step * onward)
  }
  const percent = (n: number) => `${(n / way.long) * 100}%`
  const start = turned ? way.long - to : from
  const [shown, end] = [Math.round(start), Math.round(start + to - from)]
  return (
    <div
      ref={track}
      className={`along${tall ? ' tall' : ''}`}
      role="slider"
      tabIndex={0}
      aria-label="Go along the scene"
      aria-orientation={tall ? 'vertical' : 'horizontal'}
      aria-valuemin={0}
      aria-valuemax={way.long}
      aria-valuenow={Math.round((shown + end) / 2)}
      aria-valuetext={`${shown} to ${end} of ${way.long}`}
      onKeyDown={keys}
      onPointerDown={(event) => {
        if (event.button !== 0) return
        event.currentTarget.setPointerCapture(event.pointerId)
        const pressed = at(event)
        const before = hand.camera()
        const deaf = onEscape(() => {
          letGo()
          hand.look(before)
        })
        // Held where it was taken; pressed elsewhere, the middle comes there.
        const inside = !whole && pressed >= from && pressed <= to
        grip.current = { middle: inside ? pressed - middle : 0, deaf }
        if (whole) close(pressed)
        else go(pressed - grip.current.middle)
      }}
      onPointerMove={(event) => {
        if (grip.current) go(at(event) - grip.current.middle)
      }}
      onPointerUp={letGo}
      onLostPointerCapture={letGo}
    >
      <svg
        viewBox={tall ? `0 0 ${way.short} ${way.long}` : `0 0 ${way.long} ${way.short}`}
        preserveAspectRatio="none"
        aria-hidden="true"
      >
        {marks.map(({ id, x, y, w, h }) => (
          <rect key={id} x={x} y={y} width={w} height={h} />
        ))}
      </svg>
      <span
        className="seen"
        style={
          tall
            ? { top: percent(start), height: percent(to - from) }
            : { left: percent(start), width: percent(to - from) }
        }
      />
    </div>
  )
}
