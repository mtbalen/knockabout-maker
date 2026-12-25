// The Stage: the scene as the runtime draws it, with our lines over it and the hand that moves things.
import type { Asset, ProjectDoc, Scene } from '@knockabout/model'
import { createSceneView, type SceneCanvas, type SceneCanvasOptions } from '@knockabout/runtime'
import { type Rect, type ScreenPoint, toGround, toScreen } from '@knockabout/runtime/view'
import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react'
import { Popover } from 'react-aria-components'
import {
  Button,
  Dialog,
  IconButton,
  isTyping,
  keyWords,
  MenuItems,
  Portrait,
  type Shortcut,
  Tip,
  Toggle,
  useBench,
  useLocal,
  useProject,
  useShortcuts,
  useView,
} from '../shell/ui/index.ts'
import { chosenThing } from '../things/dragging.ts'
import type { Pixels } from '../things/ink.ts'
import { chance } from '../things/make.ts'
import { isFitted, isLong } from './along.ts'
import { AlongStrip } from './along-strip.tsx'
import { gridOf, sceneIn } from './commands.ts'
import {
  cellPatch,
  fit,
  isGround,
  layerShift,
  patch,
  placed,
  type Size,
  startFrame,
  toPane,
  viewFor,
} from './geometry.ts'
import { createHand, type Hand, type HandOptions } from './hand.ts'
import { LayersButton } from './layers.tsx'
import { goOn, making, placeWhenMade, whenInHand } from './making.ts'
import { stageMenu } from './menu.ts'
import {
  drawArrow,
  drawCamera,
  drawCell,
  drawFrame,
  drawGroundEdge,
  drawHandles,
  drawLine,
  drawNext,
  drawOutside,
  drawPath,
  drawPlace,
  drawPulled,
  drawStanding,
  pen,
} from './overlay.ts'
import { Palette } from './palette.tsx'
import { wayOf } from './path.ts'
import { PathMarks } from './path-marks.tsx'
import { pathing, resetPathing } from './paths.ts'
import {
  canAnswer,
  createPointer,
  firstCopy,
  type Pointer,
  pointing,
  resetPointing,
  thingsOf,
} from './pointing.ts'
import { SpeechBox } from './speech-box.tsx'
import { offerStill } from './still.ts'
import { isTileTool, resetTools, tools } from './tools.ts'
import { ViewButton } from './view-button.tsx'
import { ViewLabel } from './view-label.tsx'
import { asItStarts, viewStart } from './view-start.ts'
import { copyNames, placeWords, shortNumber } from './words.ts'
import { WordsBox } from './words-box.tsx'
import './stage.css'

/** `extra` is what the shell adds to the header: the switch between panes, while the Rulebook is hidden. */
export function Stage({ extra }: { extra?: ReactNode }) {
  const { bench, pictures, announce, tell, focusPane } = useBench()
  const host = useRef<HTMLDivElement>(null)
  const canvas = useRef<SceneCanvas | null>(null)
  /** Draws at once what waits for the next frame, so that a quick hand points at what is there now. */
  const flush = useRef(() => {})
  const looking = useRef<NonNullable<HandOptions['look']>>(async () => null)
  const [failed, setFailed] = useState(false)
  const point = useRef<HTMLSpanElement>(null)
  const [menu, setMenu] = useState<ScreenPoint | null>(null)
  const hand = useMemo(
    () =>
      createHand({
        ...{ bench, tools, announce, tell, random: chance },
        pick(at) {
          flush.current()
          return canvas.current?.pick(at) ?? []
        },
        look: () => looking.current(),
      }),
    [bench, announce, tell],
  )
  const pointer = useMemo(
    () =>
      createPointer({
        ...{ bench, hand, tools, announce, goBack: () => focusPane('rulebook') },
        pick(at) {
          flush.current()
          return canvas.current?.pick(at) ?? []
        },
      }),
    [bench, hand, announce, focusPane],
  )
  const scene = useProject(
    ({ project }) => sceneIn(project, bench.view.get().scene) ?? project.scenes[0],
  ) as Scene
  useView((view) => view.scene)

  // The canvas is made here, not by React: one that has been let go of cannot be drawn on again.
  useEffect(() => {
    const box = host.current
    if (!box) return
    const made = document.createElement('canvas')
    made.className = 'scene'
    made.setAttribute('aria-hidden', 'true')
    box.prepend(made)
    let view: SceneCanvas
    try {
      view = createSceneView(made, {
        async get(id) {
          const { project } = bench.project.get()
          const asset = project.assets.find((each) => each.id === id) as Asset
          const file = asset && (await pictures.blob(asset))
          if (!file) throw new Error(`${asset?.name ?? id} is missing.`)
          return file
        },
      })
    } catch {
      made.remove()
      setFailed(true)
      return
    }
    canvas.current = view
    let frame = 0
    const draw = () => {
      frame = 0
      show(view, hand, pointer, bench)
    }
    flush.current = () => {
      if (frame === 0) return
      cancelAnimationFrame(frame)
      draw()
    }
    const again = () => {
      if (frame === 0) frame = requestAnimationFrame(draw)
    }
    looking.current = async () => {
      showScene(view, hand, bench.project.get().committed, {})
      view.setOverlay([])
      again()
      // It is drawn as soon as we let go, and the browser clears the canvas once it has shown the page.
      await Promise.resolve()
      return readerOf(made, hand.state.get().size)
    }
    const withdraw = offerStill(async () => {
      const { committed: project } = bench.project.get()
      const [scene, { size }] = [hand.scene(), hand.state.get()]
      const { width, height } = project.viewSize
      const { zoom } = fit({ x0: 0, y0: 0, x1: width, y1: height }, size)
      view.update(asItStarts(project, scene), scene.id, {})
      view.setCamera({ ...viewStart(project, scene), zoom })
      view.setOverlay([])
      again()
      // The same as above.
      await Promise.resolve()
      const [w, h] = [width * zoom, height * zoom]
      const k = made.width / size.width
      const copy = document.createElement('canvas')
      Object.assign(copy, { width: Math.max(1, Math.round(w * k)), height: Math.max(1, Math.round(h * k)) })
      const [left, top] = [((size.width - w) / 2) * k, ((size.height - h) / 2) * k]
      copy.getContext('2d')?.drawImage(made, left, top, w * k, h * k, 0, 0, copy.width, copy.height)
      return copy
    })
    const fitted = new ResizeObserver(() => {
      const { width, height } = box.getBoundingClientRect()
      if (width < 1 || height < 1) return
      hand.resize({ width, height })
      view.resize(width, height, devicePixelRatio)
      again()
    })
    fitted.observe(box)
    const stops = [bench.project, bench.view, hand.state, tools, pointing, pathing].map((each) =>
      each.subscribe(again),
    )
    stops.push(bench.view.subscribe(hand.arrive))
    stops.push(view.on('assetsReady', again), view.on('contextRestored', again))
    again()
    return () => {
      cancelAnimationFrame(frame)
      fitted.disconnect()
      for (const stop of stops) stop()
      canvas.current = null
      flush.current = () => {}
      looking.current = async () => null
      withdraw()
      view.destroy()
      made.remove()
    }
  }, [bench, hand, pointer, pictures])

  // Undo, the Finder and the Rulebook choose Copies too, and those may be out of sight.
  const selection = useView((view) => view.selection)
  // At once, and not with the next drawing: a click may already be waiting for the Thing.
  useEffect(() => {
    let last = bench.view.get().selection
    return bench.view.subscribe(() => {
      const now = bench.view.get().selection
      if (now !== last && now.kind === 'things') pointer.takenInHand()
      last = now
    })
  }, [bench, pointer])
  const last = useRef<string | null>(null)
  useEffect(() => {
    if (selection.kind !== 'copies') return
    const wanted = new Set(selection.ids)
    hand.reveal(hand.scene().copies.filter(({ id }) => wanted.has(id)))
  }, [selection, hand])
  // Another Copy, or none: whatever was being done to a path is done.
  useEffect(() => {
    const one = selection.kind === 'copies' && selection.ids.length === 1 ? selection.ids[0] : null
    if (last.current === one) return
    last.current = one ?? null
    pathing.set({ point: null, next: null, shown: null, lifted: false })
    if (pathing.get().drawing !== one) pathing.set({ drawing: null })
  }, [selection])
  useEffect(
    () => () => {
      resetTools()
      resetPathing()
      resetPointing()
      goOn()
    },
    [],
  )
  const drawing = useLocal(pathing, (now) => now.drawing)
  const juice = useLocal(pointing, (now) => now.juice)
  useEffect(() => {
    if (!juice) return
    const { project } = bench.project.get()
    const copy = firstCopy(project, hand.scene(), juice.on?.ref ?? null)
    flush.current()
    canvas.current?.playJuice(juice.juice, copy?.id)
    pointing.set({ juice: null })
  }, [juice, bench, hand])
  const asked = useLocal(pointing, (now) => now.question)
  const question = canAnswer(asked, scene) ? asked : null
  const byKeys = useLocal(pointing, (now) => now.byKeys)
  useEffect(() => {
    if (byKeys > 0) pointer.start()
  }, [byKeys, pointer])
  usePointer(host, hand, pointer, setMenu)
  useGoingOn()
  useShortcuts(
    'stage',
    useKeys(hand, pointer, () => setMenu(middleOf(hand))),
  )
  // Wherever the focus is: in the Placement list and in Details as well.
  useShortcuts(null, [
    {
      ...{ keys: 'delete', words: 'Delete what is selected on the Stage' },
      run: () => hand.selectedIds().length > 0 && hand.remove(),
    },
  ])
  const long = useProject(({ project }) => isLong(project, scene))
  const thing = useView(({ selection }) => (selection.kind === 'things' ? selection.ids[0] : undefined))
  const inHand = useProject(({ project }) => project.things.find(({ id }) => id === thing))
  const tool = useLocal(tools, (now) => now.tool)
  const { count, at, ghost, lifted, panning, asking, hover, size, onPath } = useLocal(
    hand.state,
    (now) => now,
  )
  // A flat scene fills the pane to its corners, so the words go into the header. A diamond leaves the corners free.
  const inHead = scene.view.kind === 'flat' && size.width >= 700
  const foot = <Foot hand={hand} scene={scene} inHand={inHand?.name ?? null} inHead={inHead} />
  const closeMenu = () => {
    setMenu(null)
    host.current?.focus({ preventScroll: true })
  }
  const holding = isTileTool(tool) || Boolean(inHand)
  // "Esc to stop" holds wherever the focus is, for a click in the Rulebook takes it there. A dialog, a menu and a field in
  // which something was typed keep the key to themselves; the Stage and the Things have an Esc of their own.
  const isInHand = Boolean(inHand)
  useEffect(() => {
    if (!isInHand) return
    const stop = ({ key, target }: KeyboardEvent) => {
      if (key !== 'Escape') return
      const at = target instanceof Element ? target : null
      if (at?.closest('[data-pane="stage"], [data-pane="things"]')) return
      if (hand.inHand()) hand.escape()
    }
    document.addEventListener('keydown', stop)
    return () => document.removeEventListener('keydown', stop)
  }, [isInHand, hand])

  return (
    <section className="stage" data-pane="stage" aria-label="Stage">
      <header className="pane-head">
        <h2>Stage</h2>
        <LayersButton hand={hand} />
        <Toggle
          small
          isSelected={isTileTool(tool)}
          onChange={(on) => tools.set({ tool: on ? 'brush' : 'select' })}
        >
          Paint
        </Toggle>
        <ViewButton hand={hand} scene={scene} />
        {inHead ? foot : <span className="push" />}
        <Zoom hand={hand} />
        {extra}
      </header>
      <div
        className={`ground${long ? ' long' : ''}${long && scene.view.kind === 'flat' && scene.height > scene.width ? ' tall' : ''}`}
      >
        <div
          ref={host}
          className={`floor${holding ? ' placing' : ''}${lifted ? ' lifted' : ''}${panning ? ' panning' : ''}${hover || onPath ? ' over' : ''}${drawing && !onPath ? ' placing' : ''}${question ? ' asking' : ''}`}
          role="application"
          aria-label={`Stage, ${scene.name}`}
          aria-describedby="stage-keys"
          // biome-ignore lint/a11y/noNoninteractiveTabindex: the same
          tabIndex={0}
        >
          {failed && (
            <p className="stopped">
              This browser could not start the drawing of the Stage. Your game is unharmed. Close other tabs
              that draw a lot, then open it again.
            </p>
          )}
          <PathMarks hand={hand} scene={scene} />
          <ViewLabel hand={hand} scene={scene} goBack={() => host.current?.focus({ preventScroll: true })} />
          <SpeechBox hand={hand} scene={scene} />
          <WordsBox hand={hand} scene={scene} goBack={() => host.current?.focus({ preventScroll: true })} />
          {question && (
            <p className="question">
              {question.words}
              <Aimed />
              <span>
                or <kbd>{keyWords('mod+/')}</kbd> and the arrows
              </span>
            </p>
          )}
          {scene.view.kind === 'isometric' && <Compass />}
          {ghost && inHand && !question && !drawing && (
            // So that nobody who only wanted to look at a Thing is surprised by one more Copy of it.
            <div
              className="ghost"
              style={{
                left: ghost.x0,
                top: ghost.y0,
                width: ghost.x1 - ghost.x0,
                height: ghost.y1 - ghost.y0,
              }}
              aria-hidden="true"
            >
              <Portrait thing={inHand} size={Math.max(ghost.x1 - ghost.x0, ghost.y1 - ghost.y0)} />
            </div>
          )}
          {count && (
            <span className="count" style={{ left: at.x + 16, top: at.y + 16 }}>
              {count}
            </span>
          )}
          <span
            ref={point}
            className="menu-point"
            style={{ left: menu?.x ?? 0, top: menu?.y ?? 0 }}
            aria-hidden="true"
          />
          {menu && (
            <Popover
              className="popover"
              triggerRef={point}
              placement="bottom start"
              offset={0}
              isOpen
              onOpenChange={(open) => {
                if (!open) closeMenu()
              }}
            >
              <MenuItems label="On the Stage" list={stageMenu(hand, bench, menu)} onClose={closeMenu} />
            </Popover>
          )}
        </div>
        {long && <AlongStrip hand={hand} scene={scene} />}
      </div>
      <p id="stage-keys" className="unseen">
        Arrows move what is selected. Comma and full stop choose the previous and next. L opens a list of
        everything here. Question mark shows all keys.
      </p>
      {!inHead && foot}
      {hand.layer().fixed && (
        <div className="foot">
          <span className="on-screen">{hand.layer().name} is on the screen, not in the scene</span>
        </div>
      )}
      {isTileTool(tool) && <Palette hand={hand} scene={scene} />}
      <Dialog
        title={`Add ${asking?.words ?? ''}?`}
        isOpen={asking !== null}
        onClose={() => hand.answer(false)}
        actions={
          <>
            <Button look="main" onPress={() => hand.answer(true)}>
              Add them
            </Button>
            <Button onPress={() => hand.answer(false)}>Cancel</Button>
          </>
        }
      >
        <p>This makes {asking?.words}. Many may slow the game.</p>
      </Dialog>
    </section>
  )
}
const middleOf = (hand: Hand): ScreenPoint => {
  const { size } = hand.state.get()
  const [handle] = hand.handles()
  return handle ? handle.at : { x: size.width / 2, y: size.height / 2 }
}

function Zoom({ hand }: { hand: Hand }) {
  const camera = useView((view) => view.cameras[view.scene])
  useLocal(hand.state, (now) => now.size)
  useProject(({ project }) => project.scenes)
  const shown = camera ?? hand.camera()
  const zoom = Math.round(shown.zoom * 100)
  const { size } = hand.state.get()
  return (
    <div className="zoom">
      <IconButton small icon="minus" name="Zoom out" keys="-" onPress={() => hand.zoomStep(-1)} />
      <Tip words="Show it at 100%">
        <Button
          small
          look="bare"
          className="mono"
          onPress={() => hand.zoomTo(1)}
          aria-label={`Zoom ${zoom}%. Show at 100%`}
        >
          {zoom}%
        </Button>
      </Tip>
      <IconButton small icon="plus" name="Zoom in" keys="+" onPress={() => hand.zoomStep(1)} />
      <Toggle
        small
        isSelected={!camera || isFitted(hand.scene(), shown, size)}
        onChange={() => hand.fitScene()}
      >
        Fit
      </Toggle>
    </div>
  )
}

/** Nothing is above or below what is shown, and much is beside it: an ordinary wheel goes along the scene. */
function goesAlong(hand: Hand): boolean {
  const [scene, { zoom }, { size }] = [hand.scene(), hand.camera(), hand.state.get()]
  return scene.view.kind === 'flat' && scene.width * zoom > size.width && scene.height * zoom <= size.height
}

/** North is up-right, and so on: spec 04 section 3.2. */
function Compass() {
  return (
    <svg className="compass" viewBox="0 0 72 48" role="img" aria-label="North is up and to the right">
      <path d="M18 36 54 12M18 12 54 36" />
      <text x="62" y="12">
        N
      </text>
      <text x="62" y="46">
        E
      </text>
      <text x="8" y="46">
        S
      </text>
      <text x="8" y="12">
        W
      </text>
    </svg>
  )
}

/** One line: what a click will do, or where the pointer is. */
function Foot(props: { hand: Hand; scene: Scene; inHand: string | null; inHead: boolean }) {
  const { hand, scene, inHand, inHead } = props
  const cell = useLocal(hand.state, (now) => now.cell ?? now.cursor)
  const lifted = useLocal(hand.state, (now) => now.lifted)
  const hover = useLocal(hand.state, (now) => now.hover)
  const tool = useLocal(tools, (now) => now.tool)
  const project = useProject((now) => now.project)
  const made = useLocal(making, (now) => now.words)
  const copy = hover ? scene.copies.find(({ id }) => id === hover) : undefined
  const say = lifted
    ? 'Click where it goes. Esc puts it back.'
    : made
      ? `${made} A click will place it.`
      : inHand && tool === 'select'
        ? `Click to place ${inHand}. Esc to stop.`
        : inHand && tool !== 'eraser'
          ? `Filling with ${inHand}, one in each square.`
          : copy
            ? `${copyNames(project, scene).get(copy.id)}, ${placeWords(scene, copy)}`
            : cell
              ? `Column ${cell.column + 1}, row ${cell.row + 1}`
              : ''
  return (
    <div className={inHead ? 'pointed-at' : 'foot'}>
      <span>{say}</span>
    </div>
  )
}

// ---- Pointer and wheel

/** Does a click place the Thing that is still being made? */
const isPlacing = () => {
  const { words, tiles } = making.get()
  return words !== null && !tiles && !isTileTool(tools.get().tool)
}
/** Whoever presses or types elsewhere has gone on, and what is being made must not call them back. */
function useGoingOn() {
  useEffect(() => {
    const look = (event: Event) => {
      const { target } = event
      if (making.get().words === null || !(target instanceof Element)) return
      if (target.closest('[data-pane="stage"]')) return
      if (event.type === 'keydown' && !isTyping(target)) return
      goOn()
    }
    document.addEventListener('pointerdown', look, true)
    document.addEventListener('keydown', look, true)
    return () => {
      document.removeEventListener('pointerdown', look, true)
      document.removeEventListener('keydown', look, true)
    }
  }, [])
}

function usePointer(
  host: React.RefObject<HTMLDivElement | null>,
  hand: Hand,
  pointer: Pointer,
  openMenu: (at: ScreenPoint) => void,
) {
  useEffect(() => {
    const box = host.current
    if (!box) return
    let space = false
    const fingers = new Map<number, ScreenPoint>()
    let pinch: { apart: number; zoom: number } | null = null
    /** Pressed for a Thing that is still being made: it is placed where the pointer is let go. */
    let planning = false
    const at = ({ clientX, clientY }: { clientX: number; clientY: number }): ScreenPoint => {
      const { left, top } = box.getBoundingClientRect()
      return { x: clientX - left, y: clientY - top }
    }
    const keys = (event: MouseEvent) => ({ shift: event.shiftKey, alt: event.altKey })
    const spread = () => {
      const [a, b] = [...fingers.values()]
      return a && b
        ? { apart: Math.hypot(a.x - b.x, a.y - b.y), x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
        : null
    }
    const on = <K extends keyof HTMLElementEventMap>(
      type: K,
      run: (event: HTMLElementEventMap[K]) => void,
      options?: AddEventListenerOptions,
    ) => {
      box.addEventListener(type, run as EventListener, options)
      return () => box.removeEventListener(type, run as EventListener, options)
    }
    const stops = [
      on('pointerdown', (event) => {
        if (event.target instanceof Element && event.target.closest('[data-own-pointer], .menu-point')) return
        // While the Rulebook asks, its field keeps focus.
        if (!pointer.asks()) box.focus({ preventScroll: true })
        event.preventDefault()
        if (event.button === 2 || (event.button === 0 && event.ctrlKey)) return
        box.setPointerCapture(event.pointerId)
        fingers.set(event.pointerId, at(event))
        const two = spread()
        if (two) {
          planning = false
          whenInHand(() => hand.cancelDrag())
          pinch = { apart: two.apart, zoom: hand.camera().zoom }
          return
        }
        const pans = space || event.button === 1
        const [point, held] = [at(event), keys(event)]
        if (pans) return hand.down(point, held, true)
        if (pointer.asks()) return pointer.down(point, held.alt)
        planning = isPlacing()
        if (!planning) whenInHand(() => hand.down(point, held, false))
      }),
      on('pointermove', (event) => {
        if (fingers.has(event.pointerId)) fingers.set(event.pointerId, at(event))
        const two = spread()
        if (pinch && two) return hand.zoomTo((pinch.zoom * two.apart) / Math.max(1, pinch.apart), two)
        const [point, held] = [at(event), keys(event)]
        if (planning) return
        if (pointer.asks() && !hand.busy()) return pointer.move(point, held.alt)
        if (hand.busy() || isPlacing()) return hand.move(point, held)
        whenInHand(() => hand.move(point, held))
      }),
      on('pointerup', (event) => {
        if (!fingers.delete(event.pointerId)) return
        if (pinch) {
          if (fingers.size === 0) pinch = null
          return
        }
        const [point, held] = [at(event), keys(event)]
        if (!planning && (hand.busy() || pointer.asks())) return hand.up(point, held)
        if (!planning) return whenInHand(() => hand.up(point, held))
        planning = false
        const plan = hand.planAt(point, held)
        if (plan) placeWhenMade(plan)
      }),
      on('pointercancel', (event) => {
        fingers.delete(event.pointerId)
        pinch = null
        planning = false
        whenInHand(() => hand.cancelDrag())
      }),
      on('pointerleave', () => {
        if (pointer.asks()) pointer.leave()
        hand.leave()
      }),
      // Pressing the Stage must not take focus from the field that asks.
      on('mousedown', (event) => {
        if (pointer.asks()) event.preventDefault()
      }),
      on('dblclick', (event) => {
        if (pointer.asks() || isPlacing() || isTileTool(tools.get().tool)) return
        if (event.target instanceof Element && event.target.closest('[data-own-pointer]')) return
        const [top] = hand.copiesAt(at(event))
        if (top) hand.write(top.id)
      }),
      on('contextmenu', (event) => {
        if (event.target instanceof Element && event.target.closest('[data-own-pointer]')) return
        event.preventDefault()
        if (pointer.asks()) return
        const point = at(event)
        const [top] = hand.copiesAt(point)
        if (top && !hand.selectedIds().includes(top.id)) hand.choose(top)
        openMenu(point)
      }),
      on(
        'wheel',
        (event) => {
          event.preventDefault()
          const scale = event.deltaMode === 1 ? 16 : 1
          const camera = hand.camera()
          if (event.ctrlKey || event.metaKey)
            return hand.zoomTo(camera.zoom * Math.exp((-event.deltaY * scale) / 200), at(event))
          const [dx, dy] =
            event.shiftKey || (event.deltaX === 0 && goesAlong(hand))
              ? [event.deltaY, 0]
              : [event.deltaX, event.deltaY]
          hand.look({
            ...camera,
            ...{ x: camera.x + (dx * scale) / camera.zoom, y: camera.y + (dy * scale) / camera.zoom },
          })
        },
        { passive: false },
      ),
      on('keydown', (event) => {
        // In a field on the Stage it is a letter.
        if (event.key !== ' ' || event.target !== box) return
        event.preventDefault()
        space = true
        box.classList.add('ready-to-pan')
      }),
      on('keyup', (event) => {
        if (event.key !== ' ') return
        space = false
        box.classList.remove('ready-to-pan')
      }),
      on('blur', () => {
        space = false
        box.classList.remove('ready-to-pan')
      }),
      // A Thing dragged from the strip.
      chosenThing.onDrop((thing, event) => {
        const point = at(event)
        const { width, height } = box.getBoundingClientRect()
        if (point.x < 0 || point.y < 0 || point.x > width || point.y > height) return false
        hand.dropThing(thing, point, keys(event))
        box.focus({ preventScroll: true })
        return true
      }),
    ]
    return () => {
      for (const stop of stops) stop()
    }
  }, [host, hand, pointer, openMenu])
}

// ---- Keys

function useKeys(hand: Hand, pointer: Pointer, menu: () => void): Shortcut[] {
  const { bench } = useBench()
  const ways = ['up', 'down', 'left', 'right'] as const
  const painting = () => isTileTool(tools.get().tool)
  const act = (keys: string, words: string, run: () => unknown): Shortcut => ({ keys, words, run })
  const arrows = ways.flatMap((way) =>
    [false, true].map((large) =>
      act(`${large ? 'shift+' : ''}${way}`, large ? `Move one grid step ${way}` : `Move ${way}`, () => {
        if (pointer.asks()) return pointer.arrow(way, large)
        if (onPoint() !== null) return hand.paths.nudge(way, large)
        // With nothing selected there is nothing to move, so the arrows move the cell that Enter uses.
        if (painting() || hand.selectedIds().length === 0) hand.moveCursor(way, large)
        else hand.nudge(way, large)
      }),
    ),
  )
  const onPoint = () => (hand.paths.open() && !hand.inHand() ? pathing.get().point : null)
  const level = (way: 1 | -1, large: boolean): boolean => {
    const { scene, selection } = bench.view.get()
    if (sceneIn(bench.project.get().project, scene)?.view.kind !== 'isometric') return false
    if (selection.kind === 'copies' && !painting()) {
      hand.raise(way, large)
      return true
    }
    tools.set({ height: Math.max(0, tools.get().height + way * (large ? 32 : 8)) })
    return true
  }
  return [
    ...arrows,
    act('esc', 'Finish, or select nothing', () => {
      const waits = making.get().words !== null
      goOn()
      return pointer.escape() || hand.escape() || waits
    }),
    act('enter', 'Place or paint at the cursor', (): boolean => {
      if (pointer.asks()) pointer.enter()
      else if (hand.paths.finish()) return true
      else if (isPlacing()) {
        const plan = hand.planAtCursor()
        if (plan) placeWhenMade(plan)
      } else if (making.get().words !== null) whenInHand(() => hand.applyCursor())
      else if (painting()) hand.applyCursor()
      else if (hand.inHand()) hand.placeAtCursor()
      else if (hand.selectedIds().length > 0) menu()
      else return false
      return true
    }),
    act('f2', 'Write the words of what is selected', () => {
      const [only, ...more] = hand.selectedIds()
      return only !== undefined && more.length === 0 && hand.write(only)
    }),
    act('space', 'Paint a square', () => (painting() ? hand.applyCursor() : false)),
    act(',', 'Previous Copy', () => hand.step(-1, false)),
    act('.', 'Next Copy', () => hand.step(1, false)),
    act('<', 'Add the previous Copy', () => hand.step(-1, true)),
    act('>', 'Add the next Copy', () => hand.step(1, true)),
    act('b', 'Next thing behind', () => hand.behind()),
    act('delete', 'Delete', () => {
      const point = onPoint()
      return point === null ? hand.remove() : hand.paths.remove(point)
    }),
    act('shift+d', 'Duplicate', () => hand.duplicate()),
    act('mod+a', 'Select all', () => hand.selectAll()),
    act('mod+c', 'Copy', () => hand.copy()),
    act('mod+x', 'Cut', () => hand.cut()),
    act('mod+v', 'Paste', () => hand.paste()),
    act('+', 'Zoom in', () => hand.zoomStep(1)),
    act('=', 'Zoom in', () => hand.zoomStep(1)),
    act('-', 'Zoom out', () => hand.zoomStep(-1)),
    act('0', 'Fit', () => hand.fitScene()),
    act('pageup', 'Raise', () => level(1, false)),
    act('pagedown', 'Lower', () => level(-1, false)),
    act('shift+pageup', 'Raise by a tile', () => level(1, true)),
    act('shift+pagedown', 'Lower by a tile', () => level(-1, true)),
  ]
}

/** What a click would choose, in numbers. */
function Aimed() {
  const { question, point, turn } = useLocal(pointing, (now) => now)
  if (question?.kind === 'point' && point)
    return (
      <output>
        X {shortNumber(point.x)}, Y {shortNumber(point.y)}
      </output>
    )
  if (question?.kind === 'direction' && turn !== null) return <output>{turn}°</output>
  return null
}

// ---- Drawing

function showScene(view: SceneCanvas, hand: Hand, project: ProjectDoc, more: SceneCanvasOptions) {
  const [scene, camera] = [hand.scene(), hand.camera()]
  const hidden = scene.layers.filter(({ editor }) => editor?.hidden).map(({ id }) => id)
  view.update(asItStarts(project, scene), scene.id, {
    hiddenLayers: hidden,
    lowWalls: tools.get().lowWalls,
    ...more,
  })
  view.setCamera({ ...toGround(scene.view, camera, 0), zoom: camera.zoom })
  return hidden
}
/** Reads a small picture of the canvas, taken now: enough to tell light from dark. */
function readerOf(canvas: HTMLCanvasElement, size: Size): (box: Rect) => Pixels {
  const k = 1 / 4
  const small = document.createElement('canvas')
  Object.assign(small, { width: Math.ceil(size.width * k), height: Math.ceil(size.height * k) })
  const pen = small.getContext('2d', { willReadFrequently: true })
  pen?.drawImage(canvas, 0, 0, size.width * k, size.height * k)
  return ({ x0, y0, x1, y1 }) => {
    const [x, y] = [Math.floor(x0 * k), Math.floor(y0 * k)]
    const [w, h] = [Math.max(1, Math.ceil(x1 * k) - x), Math.max(1, Math.ceil(y1 * k) - y)]
    // Outside the canvas all is clear, which counts as nothing.
    return pen?.getImageData(x, y, w, h).data ?? []
  }
}

function show(view: SceneCanvas, hand: Hand, pointer: Pointer, bench: ReturnType<typeof useBench>['bench']) {
  const { project } = bench.project.get()
  const { selection } = bench.view.get()
  const { tool, grid, footprints, showFading } = tools.get()
  const now = hand.state.get()
  const { size } = now
  const scene = hand.scene()
  const camera = hand.camera()
  const hidden = showScene(view, hand, project, {
    ...{ footprints, grid },
    ...(showFading ? { showFading: 'all' as const } : {}),
  })

  const { items, draw } = pen(camera, size)
  if (scene.view.kind === 'flat') {
    const [a, b] = [
      toPane({ x: 0, y: 0 }, camera, size),
      toPane({ x: scene.width, y: scene.height }, camera, size),
    ]
    drawOutside(items, { x0: a.x, y0: a.y, x1: b.x, y1: b.y }, size)
  }
  // Where the ground ends: a rectangle, or a diamond.
  drawGroundEdge(draw, patch(scene.view, { x0: 0, y0: 0, x1: scene.width, y1: scene.height }))
  drawCamera(draw, startFrame(project, scene))
  const things = new Map(project.things.map((thing) => [thing.id, thing]))
  const where = (id: string | null) => {
    const copy = id ? scene.copies.find((each) => each.id === id) : undefined
    return copy && placed(project, scene, copy, things.get(copy.thing))
  }
  for (const copy of scene.copies)
    if (copy.visible === false && !hidden.includes(copy.layer))
      drawFrame(draw, placed(project, scene, copy, things.get(copy.thing)).frame, 'hidden')
  const chosen = selection.kind === 'copies' && selection.scene === scene.id ? selection.ids : []
  for (const id of chosen) {
    const it = where(id)
    if (!it) continue
    drawStanding(draw, it)
    drawFrame(draw, it.frame, 'selected')
  }
  const over = where(now.hover)
  if (over && !chosen.includes(over.copy.id)) drawFrame(draw, over.frame, 'hover')
  const pointed = where(now.pointed)
  if (pointed) drawFrame(draw, pointed.frame, 'choosing')
  const asked = pointing.get()
  const meant = thingsOf(project, asked.thing === null ? asked.out : [asked.thing])
  if (meant.size > 0)
    for (const copy of scene.copies)
      if (meant.has(copy.thing) && !hidden.includes(copy.layer))
        drawFrame(draw, placed(project, scene, copy, things.get(copy.thing)).frame, 'choosing')
  if (now.pulled) drawPulled(draw, now.pulled)

  const layer = hand.layer()
  const plane = viewFor(scene, layer)
  if (now.lines && isGround(layer)) {
    const { across, down } = now.lines
    if (across !== undefined) drawLine(draw, plane, { x: across, y: 0 }, { x: across, y: scene.height })
    if (down !== undefined) drawLine(draw, plane, { x: 0, y: down }, { x: scene.width, y: down })
  }
  const shift = layerShift(project, scene, layer)
  const patchAt = (column: number, row: number, height = 0) =>
    cellPatch(plane, column, row, height).map(({ x, y }) => ({ x: x + shift.x, y: y + shift.y }))
  const { columns, rows } = gridOf(scene)
  // Over a Copy, a click means that Copy and not the square.
  const shown = isTileTool(tool) || (plane.kind === 'isometric' && !now.hover) ? now.cell : null
  const level = plane.kind === 'isometric' ? tools.get().height : 0
  if (shown && shown.column >= 0 && shown.row >= 0 && shown.column < columns && shown.row < rows) {
    if (level > 0) drawCell(draw, patchAt(shown.column, shown.row), 'plain')
    drawCell(draw, patchAt(shown.column, shown.row, level), 'covered')
  }
  if (now.cursor) {
    const { cursor, from } = now
    if (from) {
      const [c0, c1] = [Math.min(cursor.column, from.column), Math.max(cursor.column, from.column)]
      const [r0, r1] = [Math.min(cursor.row, from.row), Math.max(cursor.row, from.row)]
      for (let row = r0; row <= r1; row++)
        for (let column = c0; column <= c1; column++) drawCell(draw, patchAt(column, row, level), 'covered')
    }
    drawCell(draw, patchAt(cursor.column, cursor.row, level), 'cursor')
  }
  const path = pathing.get()
  if (path.all)
    for (const copy of scene.copies) {
      const it = where(copy.id)
      const thing = things.get(copy.thing)
      const way = thing && wayOf(project, thing, copy)
      if (!it || !way?.on || !way.path || chosen.includes(copy.id) || hidden.includes(copy.layer)) continue
      const { points } = way.path
      drawPath(
        items,
        points.map((p) => toPane(hand.paths.seen({ it, copy }, p), camera, size)),
        way.atEnd,
        true,
      )
    }
  const walker = hand.paths.open()
  if (walker) {
    const at = walker.points.map((p) => hand.onPane(walker, p))
    drawPath(items, at, walker.way?.atEnd ?? 'backAndForth')
    // It keeps its height all the way.
    const { height = 0 } = walker.copy
    if (height > 0 && walker.it.view.kind === 'isometric')
      drawPath(
        items,
        walker.points.map((p) => toPane(hand.paths.seen(walker, p, height), camera, size)),
        'stop',
        true,
      )
    const [from] = at.slice(-1)
    if (from && path.next && path.drawing) drawNext(items, from, hand.onPane(walker, path.next))
  }
  drawHandles(items, asked.question || path.drawing ? [] : hand.handles())
  const onPane = (p: { x: number; y: number }) => toPane(toScreen(scene.view, p, 0), camera, size)
  if (asked.question?.kind === 'point' && asked.point) drawPlace(items, onPane(asked.point))
  if (asked.question?.kind === 'direction') {
    const from = pointer.origin()
    const turn = ((asked.turn ?? asked.question.degrees) * Math.PI) / 180
    const far = { x: from.x + 80 * Math.cos(turn), y: from.y + 80 * Math.sin(turn) }
    drawArrow(items, onPane(from), onPane(far))
  }
  view.setOverlay(items)
}
