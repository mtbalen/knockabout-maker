// "You stopped here": the picture of the moment, "Go on" and "Start again", and then a still scene until somebody is
// ready. For the Play frame; an exported game has it in its own panel. docs/decisions/go-on.md.

/** The second press of two belongs to the first. Milliseconds. */
const PAUSE = 333

export interface CardParts {
  /** Gets the keys when the game goes on. */
  canvas: HTMLCanvasElement
  /** Cannot be used until then. */
  behind: readonly HTMLElement[]
  goOn(): void
  again(): void
}
export interface Card {
  /** `at`: when it was, as Date.now(). */
  show(title: string, scene: string, at: number): void
  hide(): void
}

export const whenWords = (at: number) =>
  new Date(at).toLocaleString('en-GB', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })

/** Of what the game has drawn just now. The same task: later the browser may have cleared it. */
export function smallPicture(canvas: HTMLCanvasElement): HTMLCanvasElement {
  const small = document.createElement('canvas')
  const { width, height } = canvas
  small.className = 'small'
  small.width = 480
  small.height = Math.max(1, Math.round((480 * height) / Math.max(1, width)))
  small.setAttribute('role', 'img')
  small.getContext('2d')?.drawImage(canvas, 0, 0, small.width, small.height)
  return small
}
const made = <K extends keyof HTMLElementTagNameMap>(tag: K, className: string, words = '') => {
  const element = document.createElement(tag)
  element.className = className
  element.textContent = words
  return element
}
const button = (words: string, press: () => void, className = '') => {
  const element = made('button', className, words)
  element.type = 'button'
  element.addEventListener('click', press)
  return element
}

export function makeCard(home: HTMLElement, { canvas, behind, goOn, again }: CardParts): Card {
  let is: 'card' | 'ready' | null = null
  let readySince = 0
  const element = made('section', 'going-on')
  element.setAttribute('role', 'dialog')
  element.setAttribute('aria-labelledby', 'going-on-title')
  element.hidden = true
  const ready = button(
    '',
    () => {
      if (performance.now() - readySince < PAUSE) return
      hide()
      goOn()
    },
    'ready',
  )
  ready.append(made('span', '', 'Tap or press a key when you are ready'))
  ready.hidden = true
  home.append(element, ready)

  const show = (next: typeof is) => {
    is = next
    element.hidden = next !== 'card'
    ready.hidden = next !== 'ready'
    for (const each of behind) each.inert = next !== null
  }
  const hide = () => {
    if (is === null) return
    show(null)
    element.replaceChildren()
    if (document.hasFocus()) canvas.focus()
  }
  const getReady = () => {
    readySince = performance.now()
    show('ready')
    ready.focus()
  }
  // Before the game's own keys, so that the press that goes on does nothing in the game.
  const onKey = (event: KeyboardEvent) => {
    if (is === null || event.ctrlKey || event.metaKey || event.altKey) return
    if (/^(Escape|Tab|Shift|Control|Alt|Meta|CapsLock|F\d+)$/.test(event.key)) return
    const onButton = event.target instanceof HTMLButtonElement && (event.key === 'Enter' || event.key === ' ')
    if (onButton && !event.repeat) return
    event.preventDefault()
    event.stopImmediatePropagation()
    if (event.repeat) return
    if (is === 'card') getReady()
    else ready.click()
  }
  addEventListener('keydown', onKey, { capture: true })
  element.addEventListener('click', ({ target }) => {
    if (target instanceof Element && !target.closest('button')) getReady()
  })
  return {
    show(title, scene, at) {
      const heading = made('h1', '', title)
      heading.id = 'going-on-title'
      const picture = smallPicture(canvas)
      picture.setAttribute('aria-label', scene)
      const on = button('Go on', getReady, 'choice main')
      const card = made('div', 'going-on-card')
      card.append(
        heading,
        picture,
        made('p', '', `You stopped here on ${whenWords(at)}`),
        on,
        button('Start again', again, 'choice'),
        made('p', 'hint', 'Tap or press a key to go on'),
      )
      element.replaceChildren(card)
      show('card')
      element.scrollTop = 0
      on.focus({ preventScroll: true })
    },
    hide,
  }
}
