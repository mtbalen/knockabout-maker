// The picture on the screen, and the hand that draws on it: pointer, pen, fingers and keys.
import type { Asset } from '@knockabout/model'
import type { Deed } from './commands.ts'
import type { Desk } from './desk.ts'
import { colourOf, insideOf, kit, OUTLINE, type Tool, thickOf } from './kit.ts'
import { onPaper, roomFor } from './paper.ts'
import {
  acrossMiddle,
  type Box,
  colourAt,
  cut,
  fill,
  flipped,
  inkOf,
  isClear,
  laid,
  lineShare,
  type Point,
  type Raster,
  Stroke,
  without,
} from './raster.ts'
import { steady } from './steady.ts'

export interface EaselOptions {
  host: HTMLElement
  canvas: HTMLCanvasElement
  desk(): Desk
  /** Picture pixels for each unit of the game. */
  density(): number
  /** Whole pixels, not smooth lines. */
  hard(): boolean
  mayDraw(): boolean
  /** Something for a screen reader, and for the line under the drawing. */
  say(words: string): void
  /** The part that is selected has changed. */
  selected(box: Box | null): void
  zoomed(percent: number): void
  /** The last stroke went over the edge: this is the picture with all of it, on larger paper. */
  cutOff(larger: () => Raster): void
  /** Where the paper is, for what lies over it. */
  moved(sight: { zoom: number; left: number; top: number }): void
}
interface Floating {
  /** Where the part is now, in whole pixels. */
  box: Box
  part: Raster
  /** The picture without it. */
  under: Raster
}
/** On the screen, over which trembling is evened out. */
const CALM = 9
const MARGIN = 20
const FINEST = 64

const moved = (at: Point, by: Point): Point => ({ x: at.x + by.x, y: at.y + by.y })

export type Easel = ReturnType<typeof createEasel>
export function createEasel(options: EaselOptions) {
  const { host, canvas, desk, density, hard, mayDraw, say } = options
  const pen = canvas.getContext('2d') as CanvasRenderingContext2D
  const source = document.createElement('canvas')
  const sourcePen = source.getContext('2d') as CanvasRenderingContext2D
  let picture: Raster | null = null
  let behind: HTMLCanvasElement | null = null
  let zoom = 1
  let [left, top] = [0, 0]
  let fitted = true
  let floating: Floating | null = null
  let copied: Raster | null = null
  let marquee: { a: Point; b: Point } | null = null
  /** The pointer, or the cross that the arrow keys move, in picture pixels. */
  let hover: Point | null = null
  let cross: Point | null = null
  let act: { move(to: Point, press: number): void; end(): void; drop(): void } | null = null
  let byKeys = false
  let frame = 0
  let dead = false
  let told = { zoom: 0, left: 0, top: 0 }

  // ---- Showing

  const size = () => ({ w: host.clientWidth, h: host.clientHeight })
  const show = () => {
    if (!frame && !dead) frame = requestAnimationFrame(paint)
  }
  const load = (raster: Raster | null, part?: Box | null) => {
    if (!raster) return
    if (source.width !== raster.width || source.height !== raster.height) {
      source.width = raster.width
      source.height = raster.height
      part = null
    }
    const image = new ImageData(raster.data, raster.width, raster.height)
    if (part) sourcePen.putImageData(image, 0, 0, part.x, part.y, part.w, part.h)
    else sourcePen.putImageData(image, 0, 0)
    show()
  }
  const paint = () => {
    frame = 0
    const { w, h } = size()
    const dpr = window.devicePixelRatio || 1
    const [wide, high] = [Math.max(1, Math.round(w * dpr)), Math.max(1, Math.round(h * dpr))]
    if (canvas.width !== wide || canvas.height !== high) {
      canvas.width = wide
      canvas.height = high
    }
    if (told.zoom !== zoom || told.left !== left || told.top !== top) {
      told = { zoom, left, top }
      options.moved(told)
    }
    pen.setTransform(1, 0, 0, 1, 0, 0)
    pen.clearRect(0, 0, wide, high)
    if (!picture) return
    pen.setTransform(dpr, 0, 0, dpr, 0, 0)
    const [pw, ph] = [picture.width * zoom, picture.height * zoom]
    // Squares behind it: here it is see-through.
    pen.save()
    pen.beginPath()
    pen.rect(left, top, pw, ph)
    // Neither white nor dark, so that both can be seen on it.
    pen.fillStyle = '#d5dfda'
    pen.fill()
    pen.clip()
    pen.fillStyle = '#c3d0ca'
    const tile = 12
    const [x0, y0] = [Math.max(0, Math.floor(-left / tile)), Math.max(0, Math.floor(-top / tile))]
    for (let y = y0; y * tile < ph && top + y * tile < h; y++)
      for (let x = x0 + ((x0 + y) % 2); x * tile < pw && left + x * tile < w; x += 2)
        pen.fillRect(left + x * tile, top + y * tile, tile, tile)
    pen.imageSmoothingEnabled = !(hard() || zoom * dpr > 6)
    pen.imageSmoothingQuality = 'high'
    if (behind) {
      pen.globalAlpha = 0.3
      pen.drawImage(behind, left, top, pw, ph)
      pen.globalAlpha = 1
    }
    pen.drawImage(source, left, top, pw, ph)
    pen.restore()
    if (kit.get().both) {
      pen.strokeStyle = 'rgb(29 79 196 / 0.45)'
      pen.lineWidth = 1.5
      pen.setLineDash([8, 6])
      pen.beginPath()
      pen.moveTo(left + pw / 2, top)
      pen.lineTo(left + pw / 2, top + ph)
      pen.stroke()
      pen.setLineDash([])
    }
    pen.strokeStyle = '#74867e'
    pen.lineWidth = 1
    pen.strokeRect(left - 0.5, top - 0.5, pw + 1, ph + 1)
    const box = marquee ? boxOf(marquee.a, marquee.b) : floating?.box
    if (box) {
      const [bx, by] = [left + box.x * zoom, top + box.y * zoom]
      for (const [colour, off] of [
        ['#ffffff', 0],
        ['#1d4fc4', 5],
      ] as const) {
        pen.strokeStyle = colour
        pen.lineWidth = 1.5
        pen.setLineDash([5, 5])
        pen.lineDashOffset = off
        pen.strokeRect(bx, by, box.w * zoom, box.h * zoom)
      }
      pen.setLineDash([])
    }
    const at = cross ?? hover
    if (at && mayDraw()) mark(at)
  }
  /** What the next touch would do: a ring as large as the line, or a cross. */
  const mark = (at: Point) => {
    const [x, y] = [left + at.x * zoom, top + at.y * zoom]
    const { tool } = kit.get()
    const ring = (radius: number) => {
      for (const [colour, wide] of [
        ['#ffffff', 3],
        ['#14231e', 1],
      ] as const) {
        pen.strokeStyle = colour
        pen.lineWidth = wide
        pen.beginPath()
        if (hard()) {
          const thick = thickNow()
          const back = Math.floor((thick - 1) / 2)
          const [px, py] = [Math.floor(at.x) - back, Math.floor(at.y) - back]
          pen.rect(left + px * zoom, top + py * zoom, thick * zoom, thick * zoom)
        } else pen.arc(x, y, radius, 0, 2 * Math.PI)
        pen.stroke()
      }
    }
    if (tool === 'brush' || tool === 'eraser') ring(Math.max(2, (thickNow() / 2) * zoom))
    if (!cross) return
    for (const [colour, wide] of [
      ['#ffffff', 4],
      ['#1d4fc4', 2],
    ] as const) {
      pen.strokeStyle = colour
      pen.lineWidth = wide
      pen.beginPath()
      for (const [dx, dy] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ] as const) {
        pen.moveTo(x + dx * 5, y + dy * 5)
        pen.lineTo(x + dx * 14, y + dy * 14)
      }
      pen.stroke()
    }
  }
  const thickNow = () => thickOf(kit.get().thickness, density(), hard())

  const fit = () => {
    fitted = true
    const { w, h } = size()
    if (!picture || w === 0) return
    zoom = Math.min((w - 2 * MARGIN) / picture.width, (h - 2 * MARGIN) / picture.height)
    zoom = Math.min(FINEST, Math.max(0.05, zoom))
    if (hard() && zoom > 1) zoom = Math.floor(zoom)
    left = Math.round((w - picture.width * zoom) / 2)
    top = Math.round((h - picture.height * zoom) / 2)
    options.zoomed(Math.round(zoom * density() * 100))
    show()
  }
  const zoomTo = (next: number, at: Point) => {
    fitted = false
    const to = Math.min(FINEST, Math.max(0.05, next))
    left = at.x - ((at.x - left) * to) / zoom
    top = at.y - ((at.y - top) * to) / zoom
    zoom = to
    options.zoomed(Math.round(zoom * density() * 100))
    show()
  }

  // ---- The tools

  const boxOf = (a: Point, b: Point): Box => {
    const [x, y] = [Math.floor(Math.min(a.x, b.x)), Math.floor(Math.min(a.y, b.y))]
    return { x, y, w: Math.ceil(Math.max(a.x, b.x)) - x, h: Math.ceil(Math.max(a.y, b.y)) - y }
  }
  const letGo = () => {
    floating = null
    marquee = null
    options.selected(null)
    show()
  }
  const float = (next: Floating) => {
    floating = next
    options.selected(next.box)
    show()
  }
  const merged = ({ under, part, box }: Floating) => laid(under, part, box)
  const put = (raster: Raster, deed: Deed, set?: Parameters<Desk['put']>[2]) => {
    picture = raster
    load(raster)
    desk().put(raster, deed, set)
  }

  const strokeWith = (tool: Tool, from: Point, press: number) => {
    const base = picture as Raster
    const rubs = tool === 'eraser'
    const { both } = kit.get()
    const colour = colourOf(kit.get(), hard())
    const inside = insideOf(kit.get(), hard())
    const shape = tool === 'box' || tool === 'circle'
    const outline = shape && inside === 'outlined' ? inkOf(OUTLINE) : null
    // Colour goes under a dark line, as if the line were drawn last. Begun on the line itself, it goes over it.
    const starts = Math.floor(from.y) * base.width + Math.floor(from.x)
    const outside = from.x < 0 || from.y < 0 || from.x >= base.width || from.y >= base.height
    const isUnder =
      !rubs &&
      !shape &&
      !hard() &&
      colour !== OUTLINE &&
      (outside || lineShare(base, starts, inkOf(OUTLINE)) < 0.5)
    const strokeOn = (paper: Raster) =>
      new Stroke(paper, rubs ? null : inkOf(colour), hard(), both, {
        outline,
        under: isUnder ? inkOf(OUTLINE) : null,
      })
    const stroke = strokeOn(base)
    const thick = thickNow()
    /** To draw it once more, on larger paper. */
    let again: (to: Stroke, by: Point) => void = () => {}
    const deed: Deed = rubs ? 'rub out on' : 'draw on'
    const finish = () => {
      if (!stroke.touched) return desk().drop()
      put(stroke.result, deed)
      const size = rubs || !stroke.reach ? null : roomFor(base, stroke.reach, density())
      if (!size) return
      options.cutOff(() => {
        const paper = onPaper(base, size.width, size.height)
        const whole = strokeOn(paper)
        const by = { x: (paper.width - base.width) / 2, y: (paper.height - base.height) / 2 }
        again(whole, by)
        return whole.result
      })
    }
    const drop = () => {
      desk().drop()
      picture = base
      load(base)
    }
    desk().begin()
    if (tool === 'brush' || rubs) {
      const line = steady({ ...from, thick: thick * press }, hard() ? 0 : CALM / zoom)
      picture = stroke.result
      load(picture, stroke.line(from, from, thick * press))
      const all: ReturnType<typeof line.move> = []
      const walk = (steps: ReturnType<typeof line.move>) => {
        all.push(...steps)
        for (const step of steps)
          load(stroke.result, stroke.line(step.from, step.to, step.from.thick, step.to.thick))
      }
      again = (to, by) => {
        to.line(moved(from, by), moved(from, by), thick * press)
        for (const step of all)
          to.line(moved(step.from, by), moved(step.to, by), step.from.thick, step.to.thick)
      }
      return {
        move: (to: Point, now: number) => walk(line.move({ ...to, thick: thick * now })),
        end: () => {
          walk(line.end())
          finish()
        },
        drop,
      }
    }
    const drawOn = (one: Stroke, a: Point, b: Point) => {
      if (tool === 'line') one.line(a, b, thick)
      else if (tool === 'box') one.box(a, b, thick, inside !== 'line')
      else one.oval(a, b, thick, inside !== 'line')
    }
    const draw = (to: Point) => {
      const old = stroke.reset()
      // A head drawn over the middle is one head, and not two beside each other.
      const [a, b] = both && shape ? acrossMiddle(from, to, base.width / 2) : [from, to]
      drawOn(stroke, a, b)
      again = (larger, by) => drawOn(larger, moved(a, by), moved(b, by))
      picture = stroke.result
      load(picture, old)
      load(picture, stroke.touched)
    }
    draw(from)
    return { move: draw, end: finish, drop }
  }
  const moving = (from: Point) => {
    const start = floating as Floating
    const base = picture as Raster
    const { x, y } = start.box
    desk().begin()
    let at = start
    return {
      move(to: Point) {
        const [dx, dy] = [Math.round(to.x - from.x), Math.round(to.y - from.y)]
        at = { ...start, box: { ...start.box, x: x + dx, y: y + dy } }
        picture = merged(at)
        float(at)
        load(picture)
      },
      end() {
        if (at.box.x === x && at.box.y === y) return desk().drop()
        put(merged(at), 'move part of')
      },
      drop() {
        desk().drop()
        picture = base
        float(start)
        load(base)
      },
    }
  }
  const selecting = (from: Point) => {
    letGo()
    marquee = { a: from, b: from }
    return {
      move(to: Point) {
        marquee = { a: from, b: to }
        show()
      },
      end() {
        const base = picture as Raster
        const box = marquee && boxOf(marquee.a, marquee.b)
        marquee = null
        if (box && box.w > 1 && box.h > 1) lift(base, box)
        show()
      },
      drop: letGo,
    }
  }
  const lift = (base: Raster, area: Box) => {
    const [x, y] = [Math.max(0, area.x), Math.max(0, area.y)]
    const box = {
      ...{ x, y },
      ...{ w: Math.min(base.width, area.x + area.w) - x, h: Math.min(base.height, area.y + area.h) - y },
    }
    if (box.w < 1 || box.h < 1) return
    const part = cut(base, box)
    if (isClear(part)) {
      say('Nothing is drawn there.')
      return
    }
    float({ box, part, under: without(base, box) })
    say('Selected. Drag it or use the arrows to move it, Delete to clear it.')
  }
  const pick = (at: Point) => {
    const found = picture && colourAt(picture, at)
    if (!found) return say('It is see-through there.')
    kit.set({ colour: found, tool: 'brush' })
    say(`Colour ${found}.`)
  }
  const pour = (at: Point) => {
    const base = picture as Raster
    if (at.x < 0 || at.y < 0 || at.x >= base.width || at.y >= base.height) return
    const colour = colourOf(kit.get(), hard())
    const ink = inkOf(colour)
    const { picture: once, ranOut } = fill(base, at, ink, hard())
    const other = { x: base.width - at.x, y: at.y }
    // The other side is often the same area, and then it has its colour already.
    const again = kit.get().both && colourAt(once, other) !== colour
    const twice = again ? fill(once, other, ink, hard()) : null
    put(twice && !twice.ranOut ? twice.picture : once, 'fill in')
    if (ranOut) say('The colour went all around. To fill only a shape, undo, and click inside a closed line.')
  }
  const down = (at: Point, press: number, picks: boolean) => {
    if (!picture || !mayDraw() || act) return
    const { tool } = kit.get()
    if (picks || tool === 'pick') return pick(at)
    if (tool === 'select') {
      const box = floating?.box
      const inside = box && at.x >= box.x && at.y >= box.y && at.x < box.x + box.w && at.y < box.y + box.h
      act = inside ? moving(at) : selecting(at)
      return
    }
    letGo()
    if (tool === 'fill') pour(at)
    else act = strokeWith(tool, at, press)
  }
  const up = () => {
    const done = act
    act = null
    byKeys = false
    done?.end()
  }
  const drop = () => {
    const done = act
    act = null
    byKeys = false
    done?.drop()
    show()
    return done !== null
  }

  // ---- Pointer, pen and fingers

  const fingers = new Map<number, Point>()
  let pinch: { apart: number; zoom: number; x: number; y: number } | null = null
  let pan: { id: number; from: Point; left: number; top: number } | null = null
  let space = false
  const onScreen = (event: { clientX: number; clientY: number }): Point => {
    const box = host.getBoundingClientRect()
    return { x: event.clientX - box.left, y: event.clientY - box.top }
  }
  const inPicture = ({ x, y }: Point): Point => ({ x: (x - left) / zoom, y: (y - top) / zoom })
  /** Only a pen knows how hard it is pressed. */
  const pressOf = (event: PointerEvent) =>
    event.pointerType === 'pen' && event.pressure > 0 && !hard() ? 0.4 + 1.2 * event.pressure : 1
  const spread = () => {
    const [a, b] = [...fingers.values()]
    return a && b ? { apart: Math.hypot(a.x - b.x, a.y - b.y), x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } : null
  }
  const stops: (() => void)[] = []
  const on = <K extends keyof HTMLElementEventMap>(type: K, run: (event: HTMLElementEventMap[K]) => void) => {
    host.addEventListener(type, run as EventListener, { passive: false })
    stops.push(() => host.removeEventListener(type, run as EventListener))
  }
  on('pointerdown', (event) => {
    host.focus({ preventScroll: true })
    event.preventDefault()
    cross = null
    if (event.button > 1) return
    host.setPointerCapture(event.pointerId)
    if (event.pointerType === 'touch') {
      fingers.set(event.pointerId, onScreen(event))
      const two = spread()
      if (two) {
        drop()
        pinch = { ...two, zoom }
        return
      }
    }
    if (event.button === 1 || space) {
      pan = { id: event.pointerId, from: onScreen(event), left, top }
      return
    }
    hover = inPicture(onScreen(event))
    down(hover, pressOf(event), event.altKey)
    show()
  })
  on('pointermove', (event) => {
    const here = onScreen(event)
    if (fingers.has(event.pointerId)) fingers.set(event.pointerId, here)
    const two = spread()
    if (pinch) {
      if (!two) return
      left += two.x - pinch.x
      top += two.y - pinch.y
      zoomTo((pinch.zoom * two.apart) / Math.max(1, pinch.apart), two)
      pinch = { ...pinch, x: two.x, y: two.y }
      return
    }
    if (pan) {
      if (event.pointerId !== pan.id) return
      fitted = false
      left = pan.left + here.x - pan.from.x
      top = pan.top + here.y - pan.from.y
      return show()
    }
    if (byKeys) return
    hover = event.pointerType === 'touch' && !act ? null : inPicture(here)
    // A fast hand gives several places between two pictures of the screen.
    const all = act && event.getCoalescedEvents ? event.getCoalescedEvents() : []
    for (const each of all.length > 0 ? all : [event]) act?.move(inPicture(onScreen(each)), pressOf(each))
    show()
  })
  const lifted = (event: PointerEvent, keep: boolean) => {
    fingers.delete(event.pointerId)
    if (pinch) {
      if (fingers.size === 0) pinch = null
      return
    }
    if (pan?.id === event.pointerId) {
      pan = null
      return
    }
    if (byKeys) return
    if (keep) up()
    else drop()
    if (event.pointerType === 'touch') hover = null
    show()
  }
  on('pointerup', (event) => lifted(event, true))
  on('pointercancel', (event) => lifted(event, false))
  on('pointerleave', () => {
    if (act) return
    hover = null
    show()
  })
  on('contextmenu', (event) => event.preventDefault())
  on('wheel', (event) => {
    event.preventDefault()
    if (event.ctrlKey || event.metaKey) return zoomTo(zoom * Math.exp(-event.deltaY / 200), onScreen(event))
    fitted = false
    left -= event.shiftKey ? event.deltaY : event.deltaX
    top -= event.shiftKey ? 0 : event.deltaY
    show()
  })

  // ---- Keys: the arrows move a cross, and Space puts the pen down and lifts it.

  const place = (at: Point) => {
    const unit = hard() ? 1 : density()
    return `${Math.round(at.x / unit)} across, ${Math.round(at.y / unit)} down`
  }
  const ARROWS: Record<string, readonly [number, number]> = {
    ...{ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] },
  }
  on('keydown', (event) => {
    if (!picture || event.ctrlKey || event.metaKey || event.altKey) return
    const way = ARROWS[event.key]
    if (way) {
      event.preventDefault()
      const far = (hard() ? 1 : density()) * (event.shiftKey ? 8 : 1)
      const [dx, dy] = [way[0] * far, way[1] * far]
      if (floating && kit.get().tool === 'select' && !act) {
        const { box } = floating
        const next = { ...floating, box: { ...box, x: box.x + dx, y: box.y + dy } }
        desk().begin()
        float(next)
        put(merged(next), 'move part of')
        return
      }
      const from = cross ?? hover ?? { x: picture.width / 2, y: picture.height / 2 }
      const inside = (n: number, most: number) => Math.min(most, Math.max(0, n))
      cross = { x: inside(from.x + dx, picture.width - 0.5), y: inside(from.y + dy, picture.height - 0.5) }
      if (byKeys) act?.move(cross, 1)
      say(place(cross))
      show()
      return
    }
    if (event.key === ' ' || event.key === 'Enter') {
      event.preventDefault()
      if (!cross) {
        // With the mouse over it, Space moves the paper, as elsewhere.
        if (event.key === ' ' && hover) {
          space = true
          return
        }
        cross = { x: picture.width / 2, y: picture.height / 2 }
        say(place(cross))
        return show()
      }
      if (event.repeat) return
      if (byKeys) {
        up()
        say('Done.')
      } else {
        down(cross, 1, false)
        byKeys = act !== null
        if (byKeys) say('Pen down. Move with the arrows, then press Space again.')
      }
      show()
    }
  })
  on('keyup', (event) => {
    if (event.key === ' ') space = false
  })
  on('blur', () => {
    space = false
    if (byKeys) up()
    cross = null
    show()
  })
  const watch = new ResizeObserver(() => {
    if (fitted) fit()
    show()
  })
  watch.observe(host)
  stops.push(kit.subscribe(show))

  const centre = (): Point => ({ x: size().w / 2, y: size().h / 2 })
  return {
    /** The picture has changed for another reason than a stroke here. */
    show(raster: Raster | null) {
      const other = raster?.width !== picture?.width || raster?.height !== picture?.height
      picture = raster
      letGo()
      load(raster)
      if (other || fitted) fit()
      show()
    },
    /** The frame before, dimly behind. */
    behind(raster: Raster | null) {
      if (raster) {
        behind = document.createElement('canvas')
        behind.width = raster.width
        behind.height = raster.height
        behind.getContext('2d')?.putImageData(new ImageData(raster.data, raster.width, raster.height), 0, 0)
      } else behind = null
      show()
    },
    fit,
    zoomStep: (way: 1 | -1) => zoomTo(zoom * (way > 0 ? 1.5 : 1 / 1.5), centre()),
    /** Esc: first the stroke, then the selection. False if there was neither. */
    cancel(): boolean {
      if (drop()) return true
      if (!floating) return false
      letGo()
      return true
    },
    /** Undo during a stroke has taken it back already. */
    dropStroke: drop,
    selectAll() {
      if (!picture) return
      kit.set({ tool: 'select' })
      lift(picture, { x: 0, y: 0, w: picture.width, h: picture.height })
    },
    /** What to copy: the selected part, or everything. */
    copy(): Raster | null {
      copied = floating?.part ?? picture
      if (copied) say('Copied.')
      return copied
    },
    clear() {
      if (!floating || !mayDraw()) return false
      const { under } = floating
      letGo()
      put(under, 'clear part of')
      return true
    },
    paste(part: Raster | null = copied, from?: Asset) {
      if (!picture || !part || !mayDraw()) return false
      kit.set({ tool: 'select' })
      const at = {
        x: Math.round((picture.width - part.width) / 2),
        y: Math.round((picture.height - part.height) / 2),
      }
      const next = { box: { ...at, w: part.width, h: part.height }, part, under: picture }
      put(merged(next), 'paste into', from ? { from } : undefined)
      float(next)
      say('Pasted. Drag it to its place.')
      return true
    },
    flip(way: 'across' | 'down') {
      if (!picture || !mayDraw()) return
      if (!floating) return put(flipped(picture, way), 'flip')
      const next = { ...floating, part: flipped(floating.part, way) }
      put(merged(next), 'flip')
      float(next)
    },
    /** Another picture in place of this one, as one step. */
    replace(raster: Raster, deed: Deed, set?: Parameters<Desk['put']>[2]) {
      if (!mayDraw()) return
      letGo()
      put(raster, deed, set)
      fit()
    },
    destroy() {
      drop()
      dead = true
      cancelAnimationFrame(frame)
      watch.disconnect()
      for (const stop of stops) stop()
    },
  }
}
