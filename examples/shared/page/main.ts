// Opens the game with the runtime's public functions. The same for every game in this folder.
import type { ProjectDoc } from '@knockabout/model'
import { createRuntime, type Runtime } from '@knockabout/runtime'

const find = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
const [canvas, cover] = [find<HTMLCanvasElement>('game'), find<HTMLButtonElement>('cover')]
const [help, keys] = [find<HTMLButtonElement>('help'), find('keys')]
const [soundButton, pauseButton] = [find<HTMLButtonElement>('sound'), find<HTMLButtonElement>('pause')]

/** In the single file, the project and its assets are inside the page. Otherwise they lie beside it. */
interface Inside {
  project: ProjectDoc
  files: Record<string, string>
}
const TYPES: Record<string, string> = {
  ...{ webp: 'image/webp', png: 'image/png', wav: 'audio/wav', mp3: 'audio/mpeg' },
}
async function open(): Promise<{ project: ProjectDoc; read: (file: string) => Promise<Blob> }> {
  const inside = document.getElementById('inside')?.textContent
  if (inside) {
    const { project, files } = JSON.parse(inside) as Inside
    const read = async (file: string) => {
      const bytes = Uint8Array.from(atob(files[file] ?? ''), (letter) => letter.charCodeAt(0))
      return new Blob([bytes], { type: TYPES[file.slice(file.lastIndexOf('.') + 1)] ?? '' })
    }
    return { project, read }
  }
  const get = async (path: string) => {
    const answer = await fetch(`./game/${path}`)
    if (!answer.ok) throw new Error(`${path} could not be read.`)
    return answer
  }
  const project = (await (await get('project.json')).json()) as ProjectDoc
  return { project, read: async (file) => (await get(file)).blob() }
}

// A browser may refuse to keep anything for a file opened from a folder. Then the best time lasts until it is closed.
const kept = (game: string) => {
  try {
    return JSON.parse(localStorage.getItem(game) ?? '{}')
  } catch {
    return {}
  }
}
const keep = (game: string, values: object) => {
  try {
    localStorage.setItem(game, JSON.stringify(values))
  } catch {}
}
const asked = new URLSearchParams(location.search)

async function begin(): Promise<Runtime> {
  const { project, read } = await open()
  const runtime = createRuntime({ canvas })
  const file = new Map(project.assets.map((asset) => [asset.id, asset.file]))
  const report = await runtime.load(project, { get: (id) => read(file.get(id) ?? '') })
  if (!report.ok || report.missingAssets.length > 0) throw new Error('Some of its files are missing.')

  let quiet = asked.has('muted')
  const setSound = () => {
    runtime.setPreferences({ volume: { master: quiet ? 0 : 100, music: 60, effects: 100 } })
    soundButton.textContent = quiet ? '♪̸' : '♪'
    soundButton.title = quiet ? 'Turn the sound on' : 'Turn the sound off'
    soundButton.setAttribute('aria-pressed', String(!quiet))
  }
  setSound()
  soundButton.addEventListener('click', () => {
    quiet = !quiet
    setSound()
    canvas.focus()
  })
  const show = (words: string | null) => {
    cover.hidden = words === null
    cover.textContent = words
    pauseButton.disabled = words !== null
  }
  runtime.on('state', ({ state }) => {
    if (state === 'paused') show('Paused. Press to go on')
    if (state === 'running') show(null)
  })
  const goOn = () => {
    runtime.resume()
    canvas.focus()
  }
  cover.addEventListener('click', goOn)
  help.addEventListener('click', () => {
    keys.hidden = !keys.hidden
    help.setAttribute('aria-expanded', String(!keys.hidden))
    canvas.focus()
  })
  pauseButton.addEventListener('click', () => runtime.pause())
  addEventListener('keydown', (event) => {
    if (event.code !== 'Escape' && event.code !== 'KeyP') return
    if (cover.hidden) runtime.pause()
    else goOn()
  })
  runtime.on('savedValuesChanged', (values) => keep(project.id, values))
  runtime.on('diagnostic', (diagnostic) => console.warn(diagnostic))
  const seed = asked.get('seed')
  if (asked.has('record')) runtime.startRecording()
  runtime.start({ saved: kept(project.id), ...(seed ? { seed: Number(seed) } : {}) })
  canvas.focus()
  return runtime
}

begin().then(
  // For tests, and for the curious.
  (runtime) => Object.assign(window, { runtime }),
  (fault: unknown) => {
    console.error(fault)
    cover.hidden = false
    cover.disabled = true
    cover.textContent = 'This game could not be opened. It needs a browser with WebGL.'
  },
)
