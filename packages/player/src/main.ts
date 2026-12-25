// The page inside the Play frame. It is sealed: no storage, no network, no way to the editor but one port.
import { createRuntime } from '@knockabout/runtime'
import { type FromPlayer, GREETING, readFromEditor } from './bridge.ts'
import { makeCard } from './card.ts'
import { makeEnding } from './ending.ts'
import { makePlayer } from './player.ts'
import { mirrorSpeech } from './speech.ts'

const canvas = document.querySelector('canvas') as HTMLCanvasElement

function begin(port: MessagePort) {
  const send = (message: FromPlayer) => port.postMessage(message)
  const runtime = createRuntime({ canvas })
  const speech = document.querySelector('.speech') as HTMLElement
  const tellSpeech = mirrorSpeech(runtime, speech)
  // The editor restarts the game: it knows the seed and the saved Values.
  const again = () => send({ kind: 'key', key: 'again' })
  const ending = makeEnding(document.body, { canvas, behind: [canvas, speech], again })
  runtime.on('ended', (end) => ending.tell(end))
  const card = makeCard(document.body, {
    ...{ canvas, behind: [canvas, speech], again },
    goOn() {
      player.goOn()
      // A box that was open raises no event.
      tellSpeech(runtime.inspect({ things: [] }).speech)
    },
  })
  const player = makePlayer(runtime, send, () => performance.now(), {
    addEventListener: window.addEventListener.bind(window),
    card(moment, { title, scenes }) {
      if (moment) {
        const scene = scenes.find(({ id }) => id === moment.scene)?.name ?? 'The game'
        card.show(title, scene, moment.at)
      } else card.hide()
    },
  })
  port.onmessage = ({ data }) => {
    const message = readFromEditor(data)
    if (!message) return console.error('The editor sent something that is not known here.')
    if (message.kind === 'ask' && message.ask === 'load')
      canvas.setAttribute('aria-label', message.project.title)
    player.take(message)
  }
  /** The editor gives focus to the frame, and in it the canvas has to have it. */
  const focus = () => {
    if (document.activeElement === document.body || !document.activeElement) canvas.focus()
  }
  // Before the game's own keys. Escape goes to the game as well, which may use it.
  const onKey = (event: KeyboardEvent) => {
    // WebKit lets a page in a frame choose what has focus only from a key or a click. Until then the keys come here too.
    focus()
    if (event.key === 'Escape' && !event.repeat) send({ kind: 'key', key: 'out' })
    if (event.key !== 'Enter' || !(event.ctrlKey || event.metaKey)) return
    event.preventDefault()
    event.stopImmediatePropagation()
    if (!event.repeat) send({ kind: 'key', key: 'stop' })
  }
  addEventListener('keydown', onKey, { capture: true })
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) player.shown()
  })
  focus()
  send({ kind: 'ready' })
}

const greet = (event: MessageEvent) => {
  const [port] = event.ports
  if (event.source !== parent || event.data !== GREETING || !port) return
  removeEventListener('message', greet)
  begin(port)
}
addEventListener('message', greet)
