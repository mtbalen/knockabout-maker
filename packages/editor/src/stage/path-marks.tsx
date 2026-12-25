// Over the canvas: the numbers of a path's points, the plus on each leg, and the ghost that shows how it goes.
import type { Scene } from '@knockabout/model'
import type { ScreenPoint } from '@knockabout/runtime/view'
import { useEffect, useRef, useSyncExternalStore } from 'react'
import { useBench, useLocal, useProject, useView } from '../shell/ui/index.ts'
import { startingLook, toPane } from './geometry.ts'
import type { Hand } from './hand.ts'
import { placeAlong, roundOf, type Walk, type Way, walkFrom, walkOn, wayOf } from './path.ts'
import { isShown, pathing, type Walker } from './paths.ts'
import { copyNames } from './words.ts'

const STILL = '(prefers-reduced-motion: reduce)'
export const isStill = () => matchMedia(STILL).matches

export function PathMarks({ hand, scene }: { hand: Hand; scene: Scene }) {
  // Each of these moves the marks.
  useProject((now) => now.project)
  useView((view) => view)
  useLocal(hand.state, (now) => now.size)
  const now = useLocal(pathing, (all) => all)
  const walker = hand.paths.open()
  const count = walker?.points.length ?? 0
  // Undo may take away the point that was chosen.
  useEffect(() => {
    const { point } = pathing.get()
    if (point !== null && count > 0 && point >= count) pathing.set({ point: count - 1 })
  }, [count])
  return (
    <>
      {now.all && <Names hand={hand} scene={scene} but={walker?.copy.id ?? null} />}
      {walker && (
        <div className="path-marks" aria-hidden="true">
          {hand.pluses(walker).map(({ after, at }) => (
            <span key={`plus ${after}`} className="plus" style={place(at)}>
              +
            </span>
          ))}
          {walker.points.map((p, i) => (
            <span
              // biome-ignore lint/suspicious/noArrayIndexKey: a point is known by its number
              key={i}
              className={`point${now.point === i ? ' chosen' : ''}${i === 0 ? ' first' : ''}`}
              style={place(i === 0 ? besideCopy(hand, walker) : hand.onPane(walker, p))}
            >
              {i + 1}
            </span>
          ))}
          {walker.way && count > 1 && isShown(now, isStill()) && (
            <Ghost hand={hand} walker={walker} way={walker.way} />
          )}
        </div>
      )}
      {walker && now.drawing && (
        <p className="question path-help">
          Click where {walker.name} goes{count > 1 ? ' next' : ''}.
          <span>
            <kbd>Enter</kbd> finishes
          </span>
        </p>
      )}
    </>
  )
}
const place = ({ x, y }: ScreenPoint) => ({ left: x, top: y })
/** The first number stands beside the Copy, so that the picture stays free. */
function besideCopy(hand: Hand, { it }: Walker): ScreenPoint {
  const { x0, y0, y1 } = it.frame
  const at = toPane({ x: x0, y: (y0 + y1) / 2 }, hand.camera(), hand.state.get().size)
  return { x: at.x - 14, y: at.y }
}

/** The names of the other Copies that go along a path, at the end of each. */
function Names({ hand, scene, but }: { hand: Hand; scene: Scene; but: string | null }) {
  const project = useProject((now) => now.project)
  const names = copyNames(project, scene)
  return (
    <div className="path-marks" aria-hidden="true">
      {scene.copies.flatMap((copy) => {
        const thing = project.things.find(({ id }) => id === copy.thing)
        const way = thing && wayOf(project, thing, copy)
        const end = way?.path?.points.at(-1)
        const it = hand.placed(copy)
        if (!way?.on || !end || copy.id === but) return []
        const at = toPane(hand.paths.seen({ it, copy }, end), hand.camera(), hand.state.get().size)
        return [
          <span key={copy.id} className="walker-name" style={place(at)}>
            {names.get(copy.id)}
          </span>,
        ]
      })}
    </div>
  )
}

/** For those who asked for less motion: "Next point" takes the ghost there. */
export const ghostSteps = { next: () => {} }

function Ghost({ hand, walker, way }: { hand: Hand; walker: Walker; way: Way }) {
  const { pictures } = useBench()
  const project = useProject((now) => now.project)
  const box = useRef<HTMLSpanElement>(null)
  const walk = useRef<Walk | null>(null)
  const { copy, thing, it, points } = walker
  const look = startingLook(walker.scene, thing, copy)
  const url = useSyncExternalStore(pictures.subscribe, () => (look ? pictures.portrait(project, look) : null))
  const latest = useRef({ hand, walker, way })
  latest.current = { hand, walker, way }
  useEffect(() => {
    const show = () => {
      const { hand, walker, way } = latest.current
      walk.current ??= walkFrom(walker.points, way)
      const at = placeAlong(roundOf(walker.points, way.atEnd), walk.current.along)
      const { height = 0 } = walker.copy
      const [here, home] = [
        hand.paths.seen(walker, at, height),
        hand.paths.seen(walker, { x: 0, y: 0 }, height),
      ]
      const { zoom } = hand.camera()
      if (box.current)
        box.current.style.translate = `${(here.x - home.x) * zoom}px ${(here.y - home.y) * zoom}px`
    }
    ghostSteps.next = () => {
      const { walker, way } = latest.current
      const step = () => {
        walk.current = walkOn(walk.current ?? walkFrom(walker.points, way), walker.points, {
          ...way,
          wait: 1,
        })
      }
      walk.current = { ...(walk.current ?? walkFrom(walker.points, way)), wait: 0 }
      // To the next point, where it would wait. An end that stops has none, so it begins again.
      if (walk.current.ended) walk.current = walkFrom(walker.points, way)
      else
        for (let i = 0; i < 100_000 && way.speed > 0; i++) {
          step()
          if (walk.current.wait > 0 || walk.current.ended) break
        }
      show()
    }
    show()
    if (isStill()) return
    let [frame, last, owed] = [0, performance.now(), 0]
    const go = (time: number) => {
      // Back from another tab, it does not run to catch up.
      owed = Math.min(15, owed + ((time - last) * 60) / 1000)
      last = time
      const { walker, way } = latest.current
      for (; owed >= 1; owed--)
        walk.current = walkOn(walk.current ?? walkFrom(walker.points, way), walker.points, way)
      show()
      frame = requestAnimationFrame(go)
    }
    frame = requestAnimationFrame(go)
    return () => cancelAnimationFrame(frame)
  }, [])
  // A new way to go, from the start.
  const says = JSON.stringify([way.speed, way.atEnd, way.wait, way.startPosition, way.ease, points.length])
  // biome-ignore lint/correctness/useExhaustiveDependencies: begins again when what it follows is another
  useEffect(() => {
    walk.current = null
  }, [says])
  const { zoom } = hand.camera()
  const { x0, y0, x1, y1 } = it.frame
  const at = toPane({ x: x0, y: y0 }, hand.camera(), hand.state.get().size)
  return (
    <span
      ref={box}
      className="ghost"
      style={{ left: at.x, top: at.y, width: (x1 - x0) * zoom, height: (y1 - y0) * zoom }}
    >
      {url && <img src={url} alt="" />}
    </span>
  )
}
