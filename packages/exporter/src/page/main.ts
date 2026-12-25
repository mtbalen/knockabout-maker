// The page of an exported game: a panel to start it, a menu, and the game. Words from the project are only ever set as
// text, never as HTML.
import { smallPicture, whenWords } from '@knockabout/player/card'
import { makeEnding } from '@knockabout/player/ending'
import { keepMoments } from '@knockabout/player/keeper'
import { mirrorSpeech } from '@knockabout/player/speech'
import {
  type AssetSource,
  createRuntime,
  goToMoment,
  type Moment,
  type Runtime,
  readMoment,
} from '@knockabout/runtime'
import type { Credits } from '../credits.ts'
import { type Inside, readInside } from './inside.ts'
import { keyList } from './keys.ts'
import { makeSaves } from './saves.ts'

function make<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  more: { words?: string; className?: string } = {},
  ...inside: Node[]
): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag)
  if (more.words !== undefined) element.textContent = more.words
  if (more.className) element.className = more.className
  element.append(...inside)
  return element
}
function button(words: string, press: () => void, className = ''): HTMLButtonElement {
  const made = make('button', { words, className })
  made.type = 'button'
  made.addEventListener('click', press)
  return made
}
function linkOr(words: string, address: string): HTMLElement {
  if (!/^https?:\/\//i.test(address)) return make('span', { words })
  const made = make('a', { words })
  Object.assign(made, { href: address, target: '_blank', rel: 'noopener noreferrer' })
  return made
}
const folded = (title: string, ...inside: Node[]) =>
  make('details', {}, make('summary', { words: title }), ...inside)

/** Artists first. The programs are folded into one line. */
function creditList({ maker, people, notices, programs }: Credits): Node[] {
  const out: Node[] = []
  if (maker) out.push(make('p', { words: `Made by ${maker}`, className: 'maker' }))
  for (const { name, credits } of people) {
    out.push(make('h3', { words: name }))
    const lines = credits.map(({ names, licence, licenceLink, link }) => {
      const line = make('li', { words: `${names.join(', ')}. ` }, linkOr(licence, licenceLink))
      if (link) line.append(' ', linkOr('Where it is from', link))
      return line
    })
    out.push(make('ul', {}, ...lines))
  }
  const texts = (list: Credits['notices']) =>
    list.map(({ title, text }) => folded(title, make('pre', { words: text })))
  out.push(make('p', { words: 'Made with Knockabout', className: 'with' }), ...texts(notices))
  if (programs.length > 0) out.push(folded('Programs inside this game', ...texts(programs)))
  return out
}

/** Somebody who played for less than this would not miss it, and needs no word about it. Steps. */
const WORTH_A_WORD = 3600
/** Milliseconds. */
const PAUSE = 333

const all = make('main')
const canvas = make('canvas')
const speech = make('div', { className: 'speech' })
const corner = button('', () => {}, 'corner')
/** Over the whole picture, which stands still until somebody is ready. */
const ready = button('', () => {}, 'ready')
const panel = make('section', { className: 'panel' })
canvas.id = 'game'
canvas.tabIndex = 0
canvas.setAttribute('role', 'application')
corner.setAttribute('aria-label', 'Menu')
panel.setAttribute('aria-labelledby', 'panel-title')
panel.setAttribute('role', 'dialog')
document.getElementById('wait')?.remove()
ready.hidden = true
ready.append(make('span', { words: 'Tap or press a key when you are ready' }))
all.append(canvas, speech, ready, corner, panel)
document.body.append(all)

/** Null: the game can be seen and played. */
type Screen = 'start' | 'menu' | 'keys' | 'credits' | 'broken' | 'ready' | null
let screen: Screen = null
/** Under the panel and the menu button. */
const under = make('div')
all.insertBefore(under, ready)
const ending = makeEnding(under, { canvas, behind: [canvas, speech], again: () => playAgain() })
let playAgain = () => {}

function show(next: Screen, title: string, ...inside: Node[]) {
  screen = next
  const isSeen = next === null || next === 'ready'
  panel.hidden = isSeen
  ready.hidden = next !== 'ready'
  corner.hidden = !isSeen
  for (const each of [canvas, speech]) each.inert = next !== null || ending.isOpen
  ending.element.inert = next !== null
  panel.replaceChildren()
  if (next === 'ready') return ready.focus()
  if (next === null) return ending.isOpen ? ending.focus() : canvas.focus()
  const heading = make('h1', { words: title })
  heading.id = 'panel-title'
  panel.append(make('div', { className: 'card' }, heading, ...inside))
  panel.scrollTop = 0
  panel.querySelector<HTMLElement>('button.main')?.focus()
}
const broken = (words: string) => show('broken', words)
show('broken', 'Loading')

const sceneName = ({ scenes }: Inside['project'], scene?: string) =>
  scenes.find(({ id }) => id === scene)?.name ?? 'The game'

async function begin({ project, credits, edges, file }: Inside) {
  document.body.style.background = project.barColour
  canvas.setAttribute('aria-label', project.title)
  const asked = new URLSearchParams(location.search)
  const saves = makeSaves(project, () => localStorage)
  const runtime = createRuntime({ canvas })
  let quiet = asked.has('muted')
  let hasBegun = false
  let isFaulty = false
  let kept = saves.read()
  const setSound = () =>
    runtime.setPreferences({ volume: { master: quiet ? 0 : 100, music: 100, effects: 100 } })
  setSound()

  const assets = new Map(project.assets.map((asset) => [asset.id, asset]))
  const found = project.remembers === false ? null : readMoment(saves.moment.read())
  const source: AssetSource = {
    edges,
    async get(id) {
      const asset = assets.get(id)
      if (!asset) throw new Error('No such file.')
      return file(asset)
    },
  }
  const report = await runtime.load(project, source, found ? { scene: found.scene } : {})
  if (!report.ok) return broken('This game is damaged and cannot be played.')

  const seed = Number(asked.get('seed')) || undefined
  const tellSpeech = mirrorSpeech(runtime, speech)
  const keeper = project.remembers === false ? null : keepMoments(runtime, saves.moment, window)
  if (!keeper) saves.moment.forget()

  // Where somebody stopped, or one step, to have a picture behind the panel. That step is not part of the game, which
  // begins afresh.
  runtime.start({ saved: kept, paused: true })
  let moment: Moment | null = found && goToMoment(runtime, found, kept) ? found : null
  const hasChanged = found !== null && !moment && found.steps >= WORTH_A_WORD
  const picture = moment ? smallPicture(canvas) : null
  if (picture) picture.setAttribute('aria-label', sceneName(project, moment?.scene))
  if (!moment) {
    runtime.start({ saved: kept, paused: true })
    runtime.step()
  }

  const play = (seed?: number) => {
    hasBegun = true
    isFaulty = false
    moment = null
    tellSpeech(null)
    keeper?.begin()
    runtime.start({ saved: kept, ...(seed === undefined ? {} : { seed }) })
  }
  playAgain = () => play()
  let readySince = 0
  const goOn = () => {
    if (hasBegun) runtime.resume()
    else if (moment) {
      readySince = performance.now()
      show('ready', '')
    } else play(seed)
  }
  ready.addEventListener('click', () => {
    // The second tap of two belongs to the first.
    if (performance.now() - readySince < PAUSE) return
    hasBegun = true
    keeper?.begin()
    runtime.resume()
    tellSpeech(runtime.inspect({ things: [] }).speech)
  })
  const home = () => {
    const keys = keyList(project)
    const whole = document.fullscreenEnabled
      ? button(document.fullscreenElement ? 'Leave full screen' : 'Full screen', () => {
          const change = document.fullscreenElement ? document.exitFullscreen() : all.requestFullscreen()
          change.catch(() => {})
        })
      : null
    const sound = button(quiet ? 'Turn sound on' : 'Turn sound off', () => {
      quiet = !quiet
      setSound()
      sound.textContent = quiet ? 'Turn sound on' : 'Turn sound off'
    })
    const row = make('div', { className: 'row' }, ...(whole ? [whole] : []), sound)
    if (keys.length > 0) row.append(button('Keys', () => showKeys(keys)))
    row.append(button('Credits', showCredits))
    if (!hasBegun) {
      const by = credits.maker ? [make('p', { words: `by ${credits.maker}` })] : []
      const hint = (words: string) => make('p', { words, className: 'hint' })
      if (moment && picture) {
        const when = make('p', { words: `You stopped here on ${whenWords(moment.at)}` })
        const buttons = [button('Go on', goOn, 'main'), button('Start again', () => play(seed))]
        show(
          'start',
          project.title,
          ...by,
          picture,
          when,
          ...buttons,
          hint('Tap or press a key to go on'),
          row,
        )
        return
      }
      const changed = 'This game has changed since you last played, so it starts from the beginning.'
      if (hasChanged) by.push(make('p', { words: changed }))
      show(
        'start',
        project.title,
        ...by,
        button('Play', goOn, 'main'),
        hint('Tap or press a key to play'),
        row,
      )
      return
    }
    const again = button('Start again', () => play(), isFaulty ? 'main' : '')
    if (isFaulty) show('menu', 'Something went wrong in this game', again, row)
    else if (ending.isOpen) show('menu', project.title, button('Back', goOn, 'main'), again, row)
    else show('menu', 'Paused', button('Continue', goOn, 'main'), again, row)
  }
  const back = () => button('Back', home, 'main')
  const showCredits = () => show('credits', 'Credits', back(), ...creditList(credits))
  const showKeys = (keys: ReturnType<typeof keyList>) => {
    const rows = keys.map(({ name, keys }) =>
      make(
        'tr',
        {},
        make('th', { words: name }),
        make('td', {}, ...keys.map((words) => make('kbd', { words }))),
      ),
    )
    show('keys', 'Keys', back(), make('table', {}, make('tbody', {}, ...rows)))
  }

  runtime.on('state', ({ state }) => {
    // A hidden tab pauses by itself.
    if (state === 'paused' && hasBegun) home()
    if (state === 'running') show(null, '')
  })
  runtime.on('pausePressed', () => runtime.pause())
  runtime.on('ended', (end) => ending.tell(end))
  runtime.on('savedValuesChanged', (values) => {
    kept = values
    saves.write(values)
  })
  runtime.on('diagnostic', (diagnostic) => {
    console.warn(diagnostic)
    if (diagnostic.code !== 'engineFault') return
    isFaulty = true
    home()
  })
  document.addEventListener('fullscreenchange', () => {
    if (screen === 'start' || screen === 'menu') home()
  })
  corner.addEventListener('click', () => runtime.pause())

  const usesEscape = project.controls.some(({ keys }) => keys.includes('Escape'))
  // Before the game's own keys, so that the press that starts it does nothing in it.
  const onKey = (event: KeyboardEvent) => {
    const take = (act: () => void) => {
      event.preventDefault()
      event.stopImmediatePropagation()
      act()
    }
    // A key still held from the panel before would press the button here.
    if (event.repeat && screen === 'ready') return take(() => {})
    if (event.repeat || event.ctrlKey || event.metaKey || event.altKey) return
    if (event.key === 'Escape') {
      if (screen === null && !usesEscape) take(() => runtime.pause())
      else if (screen === 'ready') take(home)
      else if (screen === 'menu' && !isFaulty) take(goOn)
      else if (screen === 'keys' || screen === 'credits') take(home)
      return
    }
    const isAsking = screen === 'start' || screen === 'ready'
    if (!isAsking || /^(Tab|Shift|Control|Alt|Meta|CapsLock|F\d+)/.test(event.key)) return
    const onButton = event.target instanceof HTMLButtonElement && (event.key === 'Enter' || event.key === ' ')
    if (!onButton) take(screen === 'ready' ? () => ready.click() : goOn)
  }
  addEventListener('keydown', onKey, { capture: true })
  // Anywhere but on a button of its own.
  panel.addEventListener('click', ({ target }) => {
    if (screen === 'start' && target instanceof Element && !target.closest('button, a')) goOn()
  })

  home()
  // For tests, and for the curious. There is nothing in this page but the game.
  Object.assign(window, { runtime } satisfies { runtime: Runtime })
}

readInside(document)
  .then(begin)
  .catch((fault: unknown) => {
    console.error(fault)
    broken('This game could not be opened. Try another browser, or a newer one.')
  })
