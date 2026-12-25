// The end of a game, over its picture: spec 04 section 5. Shared by the Play frame and by exported games. The words come
// from the project, so they are only ever set as text.
import type { EndInfo } from '@knockabout/runtime'

/** Whoever was still pressing keys when the game ended must not start it again by accident. Milliseconds. */
const PAUSE = 333
/** In this frame it is surely on the screen: a slow computer shows a picture two or three frames after it was drawn. */
const ON_SCREEN = 4
/** Longer words than this are set smaller. */
const LONG = 28
/** Of the standard gamepad: the four round buttons, and Start. */
const PAD_BUTTONS = [0, 1, 2, 3, 9]

export interface EndingParts {
  /** Gets the keys back when the panel goes. */
  canvas: HTMLElement
  /** Cannot be used while the panel is there. */
  behind: readonly HTMLElement[]
  again(): void
}
export interface Ending {
  /** Make it inert to lay something else over it. */
  readonly element: HTMLElement
  readonly isOpen: boolean
  /** Null takes the panel away. */
  tell(end: EndInfo | null): void
  focus(): void
}

const made = (tag: string, className: string, words = '') => {
  const element = document.createElement(tag)
  element.className = className
  element.textContent = words
  return element
}
/** Buttons that are down on any gamepad. A frame without permission has none. */
function padButtons(): Set<string> {
  try {
    return new Set(
      navigator
        .getGamepads()
        .flatMap((pad) =>
          pad?.connected
            ? PAD_BUTTONS.flatMap((i) => (pad.buttons[i]?.pressed ? [`${pad.index} ${i}`] : []))
            : [],
        ),
    )
  } catch {
    return new Set()
  }
}

export function makeEnding(home: HTMLElement, { canvas, behind, again }: EndingParts): Ending {
  const element = made('section', 'ending')
  element.setAttribute('role', 'dialog')
  element.setAttribute('aria-labelledby', 'ending-words')
  element.hidden = true
  home.append(element)
  let button: HTMLButtonElement | null = null
  /** When it was first seen, on the clock of `event.timeStamp`. Until then no press can be meant for it. */
  let shown = Number.POSITIVE_INFINITY
  let frames = 0
  /** When the gamepads were last looked at. */
  let looked = 0
  let asked = false
  let frame = 0
  /** Down since before the panel came, so they do not count until they are let go. */
  let stale = new Set<string>()

  const isWaiting = () => button !== null && !element.inert
  /** `made`: when the press was made. A page that was busy hears of it later, and that must not make it a late one. */
  const press = (made: number) => {
    if (!isWaiting() || asked || made - shown < PAUSE) return
    asked = true
    again()
  }
  const focus = () => button?.focus({ preventScroll: true })
  // Taken on the window: in a frame WebKit gives nothing focus before the first key or click.
  const onKey = (event: KeyboardEvent) => {
    if (!isWaiting() || !['Enter', ' '].includes(event.key)) return
    if (event.ctrlKey || event.metaKey || event.altKey) return
    event.preventDefault()
    event.stopImmediatePropagation()
    if (event.type === 'keydown' && !event.repeat) press(event.timeStamp)
  }
  const onFrame = () => {
    frame = requestAnimationFrame(onFrame)
    const now = performance.now()
    if (++frames === ON_SCREEN) shown = now
    // A gamepad does not tell when a button went down: only that it was not down at the last look.
    const before = looked
    looked = now
    const down = padButtons()
    if (!isWaiting()) {
      stale = down
      return
    }
    stale = new Set([...stale].filter((name) => down.has(name)))
    if (down.size === stale.size) return
    // Too early counts as down before.
    if (before - shown < PAUSE) stale = down
    else press(before)
  }
  const listen = (to: 'addEventListener' | 'removeEventListener') => {
    window[to]('keydown', onKey as EventListener, { capture: true })
    window[to]('keyup', onKey as EventListener, { capture: true })
    window[to]('focus', focus)
  }
  const close = () => {
    button = null
    listen('removeEventListener')
    cancelAnimationFrame(frame)
    element.hidden = true
    element.replaceChildren()
    for (const each of behind) each.inert = false
    // A click on the button leaves focus nowhere in WebKit, so this does not ask where it was.
    if (document.hasFocus()) canvas.focus()
  }
  return {
    element,
    get isOpen() {
      return button !== null
    },
    tell(end) {
      if (button) close()
      if (!end) return
      const words = made('h1', end.words.length > LONG ? 'long' : '', end.words)
      words.id = 'ending-words'
      const card = made('div', `ending-card ${end.result}`)
      card.append(words)
      if (end.score) {
        const score = made('p', 'ending-score')
        score.append(made('span', '', end.score.name), ' ', made('strong', '', end.score.text))
        card.append(score)
      }
      button = made('button', '', 'Play again') as HTMLButtonElement
      button.type = 'button'
      button.addEventListener('click', (event) => press(event.timeStamp))
      card.append(button)
      element.replaceChildren(card)
      element.hidden = false
      element.scrollTop = 0
      shown = Number.POSITIVE_INFINITY
      frames = 0
      asked = false
      stale = padButtons()
      for (const each of behind) each.inert = true
      listen('addEventListener')
      frame = requestAnimationFrame(onFrame)
      // Not from somebody who writes a rule while the game runs beside it.
      if (document.hasFocus()) focus()
    },
    focus,
  }
}
