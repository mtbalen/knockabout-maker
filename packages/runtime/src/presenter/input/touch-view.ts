// Draws the controls on the screen, over the canvas. Fingers are found by touch.ts, so nothing here takes a press.
import type { ScreenPoint } from '../../view/index.ts'
import {
  ARROWS,
  STICK_REACH,
  type Steering,
  type TouchArea,
  type TouchLayout,
  type TouchState,
} from './touch.ts'
import { fitLabel, LINE, type Measure } from './touch-label.ts'

export interface TouchView {
  /** The parts of the canvas, in CSS pixels. */
  measure(): TouchArea
  /** Null hides everything. */
  show(what: { layout: TouchLayout; steering: Steering; state: TouchState } | null): void
  /** Calls back when the size of the canvas or the window changes. */
  onResize(handler: () => void): void
  destroy(): void
}
const FONT = 'system-ui, sans-serif'
type Style = Partial<
  Record<
    | 'position'
    | 'left'
    | 'top'
    | 'width'
    | 'height'
    | 'display'
    | 'pointerEvents'
    | 'borderRadius'
    | 'boxSizing'
    | 'border'
    | 'background'
    | 'color'
    | 'font'
    | 'lineHeight'
    | 'alignItems'
    | 'justifyContent'
    | 'textAlign'
    | 'whiteSpace'
    | 'overflow'
    | 'padding'
    | 'opacity'
    | 'visibility'
    | 'userSelect',
    string
  >
>
/** Set one by one, because the page's security policy refuses style attributes in HTML. */
function part(parent: HTMLElement, style: Style): HTMLElement {
  const element = parent.ownerDocument.createElement('div')
  Object.assign(element.style, style)
  parent.append(element)
  return element
}
/**
 * Where the game's picture is on the canvas. `toView` only moves and scales, so two points tell all. Before the
 * picture has a size it may give nonsense: then the whole canvas counts.
 */
export function pictureOn(
  size: { width: number; height: number },
  view: { width: number; height: number },
  toView: (point: ScreenPoint) => ScreenPoint,
): TouchArea['view'] {
  const a = toView({ x: 0, y: 0 })
  const b = toView({ x: 100, y: 100 })
  const [kx, ky] = [(b.x - a.x) / 100, (b.y - a.y) / 100]
  const [x0, y0] = [-a.x / kx, -a.y / ky]
  const found = { x0, y0, x1: x0 + view.width / kx, y1: y0 + view.height / ky }
  const sound = Object.values(found).every(Number.isFinite) && found.x1 > found.x0 && found.y1 > found.y0
  return sound ? found : { x0: 0, y0: 0, x1: size.width, y1: size.height }
}

export function makeTouchView(
  canvas: HTMLCanvasElement,
  viewSize: () => { width: number; height: number },
  toView: (point: ScreenPoint) => ScreenPoint,
): TouchView {
  const page = canvas.ownerDocument
  const holder = page.createElement('div')
  holder.dataset.knockabout = 'touch'
  Object.assign(holder.style, {
    position: 'fixed',
    pointerEvents: 'none',
    userSelect: 'none',
    display: 'none',
    overflow: 'hidden',
  })
  const probe = part(holder, { position: 'absolute', visibility: 'hidden' })
  probe.style.padding =
    'env(safe-area-inset-top, 0px) env(safe-area-inset-right, 0px) env(safe-area-inset-bottom, 0px) env(safe-area-inset-left, 0px)'
  const drawing = part(holder, { position: 'absolute' })
  for (const element of [probe, drawing]) element.setAttribute('aria-hidden', 'true')
  // Kept while they are the same buttons, so that a screen reader does not lose its place at every press.
  const buttons = part(holder, { position: 'absolute' })
  let shown = ''
  const pen = page.createElement('canvas').getContext('2d')
  const measure: Measure = (words, size) => {
    if (!pen) return words.length * size * 0.6
    pen.font = `600 ${size}px ${FONT}`
    return pen.measureText(words).width
  }
  let changed = () => {}
  const onChange = () => changed()
  const observer = new ResizeObserver(onChange)
  observer.observe(canvas)
  const window = page.defaultView
  window?.addEventListener('resize', onChange)

  const paint = (element: HTMLElement, at: ScreenPoint, r: number, pressed: boolean) => {
    const style: Style = {
      position: 'absolute',
      boxSizing: 'border-box',
      left: `${at.x - r}px`,
      top: `${at.y - r}px`,
      width: `${2 * r}px`,
      height: `${2 * r}px`,
      borderRadius: '50%',
      // Light inside dark, so that it shows on any picture.
      border: '2px solid rgba(255, 255, 255, 0.85)',
      background: pressed ? 'rgba(255, 255, 255, 0.55)' : 'rgba(20, 20, 30, 0.45)',
      color: pressed ? '#14141e' : '#ffffff',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      textAlign: 'center',
      whiteSpace: 'pre',
      overflow: 'hidden',
    }
    Object.assign(element.style, style)
  }
  const write = (element: HTMLElement, label: string, r: number) => {
    const { lines, size } = fitLabel(label, r, measure)
    element.style.font = `600 ${size}px/${LINE} ${FONT}`
    element.textContent = lines.join('\n')
  }
  const circle = (at: ScreenPoint, r: number, pressed: boolean, label = '') => {
    const element = part(drawing, {})
    paint(element, at, r, pressed)
    if (label) write(element, label, r)
  }
  const safeInsets = (rect: DOMRect): TouchArea['safe'] => {
    const none = { left: 0, right: 0, top: 0, bottom: 0 }
    if (!window) return none
    const style = window.getComputedStyle(probe)
    const inset = (side: 'Left' | 'Right' | 'Top' | 'Bottom') =>
      Number.parseFloat(style[`padding${side}`]) || 0
    // They belong to the window. The canvas may already be clear of them.
    return {
      left: Math.max(0, inset('Left') - rect.left),
      top: Math.max(0, inset('Top') - rect.top),
      right: Math.max(0, inset('Right') - (window.innerWidth - rect.right)),
      bottom: Math.max(0, inset('Bottom') - (window.innerHeight - rect.bottom)),
    }
  }
  return {
    measure() {
      if (!holder.isConnected) canvas.after(holder)
      const rect = canvas.getBoundingClientRect()
      const size = { width: rect.width, height: rect.height }
      return { ...size, view: pictureOn(size, viewSize(), toView), safe: safeInsets(rect) }
    },
    show(what) {
      holder.style.display = what ? 'block' : 'none'
      drawing.replaceChildren()
      if (!what) return
      if (!holder.isConnected) canvas.after(holder)
      const { left, top, width, height } = canvas.getBoundingClientRect()
      Object.assign(holder.style, {
        left: `${left}px`,
        top: `${top}px`,
        width: `${width}px`,
        height: `${height}px`,
      })
      const { layout, steering, state } = what
      const { rest } = layout
      if (steering === 'stick') {
        const base = state.stick?.base ?? rest
        circle(base, STICK_REACH, false)
        circle(state.stick?.at ?? rest, STICK_REACH * 0.45, state.stick !== null)
      }
      if (steering === 'arrows') {
        const { r, apart } = ARROWS
        circle({ x: rest.x - apart, y: rest.y }, r, state.ways.has('left'), '◀')
        circle({ x: rest.x + apart, y: rest.y }, r, state.ways.has('right'), '▶')
      }
      const now = JSON.stringify(layout.buttons.map(({ id, label, name, r }) => [id, label, name, r]))
      if (now !== shown) {
        shown = now
        buttons.replaceChildren()
        for (const { label, name, r } of layout.buttons) {
          const element = part(buttons, {})
          element.setAttribute('role', 'button')
          element.setAttribute('aria-label', name)
          write(element, label, r)
        }
      }
      layout.buttons.forEach((button, i) => {
        const element = buttons.children[i] as HTMLElement
        paint(element, button, button.r, state.buttons.has(button.id))
      })
    },
    onResize(handler) {
      changed = handler
    },
    destroy() {
      observer.disconnect()
      window?.removeEventListener('resize', onChange)
      holder.remove()
    },
  }
}
