// On the edge of what the player sees at the start: a label to move it by, and what it follows.
import type { Scene } from '@knockabout/model'
import { type ScreenPoint, toGround, toScreen } from '@knockabout/runtime/view'
import { type KeyboardEvent, type PointerEvent, useEffect, useRef } from 'react'
import { MenuButton, useBench, useLocal, useProject, useView } from '../shell/ui/index.ts'
import type { Drag } from '../state/index.ts'
import { startFrame, toPane } from './geometry.ts'
import type { Hand } from './hand.ts'
import { pathing } from './paths.ts'
import { pointing } from './pointing.ts'
import { tools } from './tools.ts'
import { followable, followWith, moveView } from './view-commands.ts'
import { fitsView, heldInside, viewStart } from './view-start.ts'
import { onEscape } from './while-held.ts'
import { shortNumber } from './words.ts'

const ARROWS: Record<string, readonly [number, number]> = {
  ...{ ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] },
}

/** "Follows Crab", with the list to choose from. On the Stage and in Details. */
export function FollowsButton({ scene }: { scene: Scene }) {
  const { bench, announce } = useBench()
  const project = useProject((now) => now.project)
  const { now, all } = followable(project, scene.id)
  const names = now.map(({ name }) => name).join(' and ')
  const follow = (thing: string | null, words: string) => {
    bench.project.run(followWith, { scene: scene.id, thing })
    announce(words)
  }
  return (
    <MenuButton
      small
      label="What the view follows"
      list={[
        {
          ...{ id: 'nothing', words: 'Nothing', isChosen: now.length === 0 },
          run: () => follow(null, 'The view follows nothing'),
        },
        ...all.map(({ id, name }) => ({
          ...{ id, words: name, isChosen: now.length === 1 && now[0]?.id === id },
          run: () => follow(id, `The view follows ${name}`),
        })),
      ]}
    >
      Follows {names || 'nothing'}
    </MenuButton>
  )
}

export function ViewLabel({ hand, scene, goBack }: { hand: Hand; scene: Scene; goBack(): void }) {
  const project = useProject((now) => now.project)
  useView((view) => view.cameras)
  const size = useLocal(hand.state, (now) => now.size)
  const isBusy = useLocal(pathing, ({ drawing }) => drawing !== null)
  const asks = useLocal(pointing, ({ question }) => question !== null)
  const selects = useLocal(tools, ({ tool }) => tool === 'select')
  // A game of one screen has nothing to move.
  if (fitsView(project, scene) || isBusy || asks || !selects) return null
  const { x0, y0 } = startFrame(project, scene)
  const at = toPane({ x: x0, y: y0 }, hand.camera(), size)
  const follows = followable(project, scene.id).now.length > 0
  return (
    <div
      className="view-label"
      data-own-pointer
      style={{
        left: `clamp(4px, ${Math.round(at.x)}px, calc(100% - ${follows ? 160 : 290}px))`,
        top: `clamp(4px, ${Math.round(at.y) - 32}px, calc(100% - 34px))`,
      }}
    >
      {!follows && <Mover hand={hand} scene={scene} goBack={goBack} />}
      <FollowsButton scene={scene} />
    </div>
  )
}

function Mover({ hand, scene, goBack }: { hand: Hand; scene: Scene; goBack(): void }) {
  const { bench, announce } = useBench()
  const project = useProject((now) => now.project)
  const held = useRef<{
    from: ScreenPoint
    start: ScreenPoint
    drag: Drag<never>
    moved: boolean
    deaf(): void
  } | null>(null)
  useEffect(() => () => held.current?.deaf(), [])
  const { x, y } = viewStart(project, scene)
  const place = (now = viewStart(bench.project.get().project, hand.scene())) =>
    announce(`The view starts at X ${shortNumber(now.x)}, Y ${shortNumber(now.y)}`)
  /** On whole pixels, and with its edges on the lines of the tiles if they are near. */
  const placeFor = (to: ScreenPoint, free: boolean) => {
    const { view } = scene
    const inside = heldInside(project, scene, to)
    if (view.kind === 'flat' && !free) {
      const reach = 8 / hand.camera().zoom
      const { width, height } = project.viewSize
      const snap = (n: number, half: number, tile: number, all: number) => {
        // The edge of the scene wins over a line beside it: the last row of tiles may be cut.
        const line = Math.round((n - half) / tile) * tile + half
        return [half, all - half, line].find((each) => Math.abs(each - n) <= reach) ?? n
      }
      const near = {
        x: snap(inside.x, width / 2, view.tile.width, scene.width),
        y: snap(inside.y, height / 2, view.tile.height, scene.height),
      }
      Object.assign(inside, heldInside(project, scene, near))
    }
    const ground = toGround(view, inside, 0)
    return { x: Math.round(ground.x) || 0, y: Math.round(ground.y) || 0 }
  }
  const preview = (event: PointerEvent) => {
    const now = held.current
    if (!now) return
    const [dx, dy] = [event.clientX - now.from.x, event.clientY - now.from.y]
    if (!now.moved && Math.hypot(dx, dy) < 3) return
    now.moved = true
    const { zoom } = hand.camera()
    const to = placeFor({ x: now.start.x + dx / zoom, y: now.start.y + dy / zoom }, event.altKey)
    if (now.drag.active) now.drag.preview({ scene: scene.id, ...to } as never)
  }
  const letGo = (keep: boolean) => {
    const now = held.current
    held.current = null
    now?.deaf()
    if (!now?.drag.active) return
    if (!keep || !now.moved) return now.drag.cancel()
    now.drag.commit()
    place()
  }
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.altKey || event.ctrlKey || event.metaKey) return
    const way = ARROWS[event.key]
    if (event.key === 'Escape') goBack()
    else if (way) {
      const step = event.shiftKey ? scene.view.tile : { width: 1, height: 1 }
      const to = toScreen(scene.view, { x: x + way[0] * step.width, y: y + way[1] * step.height }, 0)
      const ground = toGround(scene.view, heldInside(project, scene, to), 0)
      const next = { x: Math.round(ground.x) || 0, y: Math.round(ground.y) || 0 }
      bench.project.run(moveView, { scene: scene.id, ...next }, { merge: `view ${scene.id}` })
      place(next)
    } else return
    event.preventDefault()
    event.stopPropagation()
  }
  return (
    <button
      type="button"
      className="mover"
      aria-description="Drag it, or move it with the arrow keys. With Shift it goes a tile at a time."
      onKeyDown={onKeyDown}
      onPointerDown={(event) => {
        if (event.button !== 0) return
        event.currentTarget.setPointerCapture(event.pointerId)
        event.currentTarget.focus({ preventScroll: true })
        const drag = bench.project.drag(moveView) as Drag<never>
        const start = toScreen(scene.view, viewStart(project, scene), 0)
        held.current = {
          from: { x: event.clientX, y: event.clientY },
          start,
          drag,
          moved: false,
          deaf: onEscape(() => letGo(false)),
        }
        // Details then show the numbers.
        bench.view.set({ selection: { kind: 'nothing' } })
      }}
      // Safari would now give the focus to the Stage behind it, and the arrow keys with it.
      onMouseDown={(event) => event.preventDefault()}
      onPointerMove={preview}
      onPointerUp={() => letGo(true)}
      onPointerCancel={() => letGo(false)}
      onClick={() => bench.view.set({ selection: { kind: 'nothing' } })}
    >
      The view starts here
    </button>
  )
}
