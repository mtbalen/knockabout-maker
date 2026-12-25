import recipes from '../game-sounds/recipes.json' with { type: 'json' }
import { GAME_SOUNDS } from '../src/game-sounds.ts'
import {
  encodeWav,
  FAMILY_IDS,
  familyName,
  LIMITS,
  moreLikeThis,
  NO_TWEAKS,
  newSound,
  parseRecipe,
  type Recipe,
  render,
  type Sound,
  type Tweaks,
} from '../src/index.ts'

const find = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
const wave = find<HTMLCanvasElement>('wave')
const playButton = find<HTMLButtonElement>('play')
const undoButton = find<HTMLButtonElement>('undo')
const redoButton = find<HTMLButtonElement>('redo')

interface Step {
  name: string
  recipe: Recipe
}
const anySeed = () => crypto.getRandomValues(new Uint32Array(1))[0] as number
const past: Step[] = []
const future: Step[] = []
let now: Step = { name: familyName('jump'), recipe: newSound('jump', anySeed()) }
let sound: Sound = render(now.recipe)

// ---- Playing. The audio context is made on the first press, because browsers keep sound off until then.
let context: AudioContext | undefined
let playing: AudioBufferSourceNode | undefined

function stop() {
  playing?.stop()
  playing = undefined
  playButton.textContent = 'Play'
}
function play() {
  stop()
  context ??= new AudioContext()
  void context.resume()
  const buffer = context.createBuffer(1, sound.samples.length, sound.rate)
  buffer.copyToChannel(sound.samples, 0)
  const source = context.createBufferSource()
  source.buffer = buffer
  source.loop = now.recipe.loop !== null
  source.connect(context.destination)
  source.onended = () => {
    if (playing === source) stop()
  }
  source.start()
  playing = source
  if (source.loop) playButton.textContent = 'Stop'
}

// ---- Showing
function draw() {
  const scale = window.devicePixelRatio
  const width = Math.round(wave.clientWidth * scale)
  const height = Math.round(wave.clientHeight * scale)
  wave.width = width
  wave.height = height
  const paint = wave.getContext('2d') as CanvasRenderingContext2D
  paint.fillStyle = getComputedStyle(wave).color
  const { samples } = sound
  for (let x = 0; x < width; x++) {
    const from = Math.floor((x * samples.length) / width)
    const to = Math.max(from + 1, Math.floor(((x + 1) * samples.length) / width))
    let high = 0
    let low = 0
    for (let i = from; i < to; i++) {
      high = Math.max(high, samples[i] as number)
      low = Math.min(low, samples[i] as number)
    }
    const top = (0.5 - high * 0.65) * height
    paint.fillRect(x, top, 1, Math.max(scale, (high - low) * 0.65 * height))
  }
}

const seconds = () => `${(sound.samples.length / sound.rate).toFixed(2)} seconds`

const steps = (n: number, up: string, down: string) =>
  n === 0 ? 'As made' : `${Math.abs(n)} ${Math.abs(n) === 1 ? 'step' : 'steps'} ${n > 0 ? up : down}`
const percent = (n: number) => (n === 0 ? 'None' : `${Math.round(n * 100)}%`)
interface Slider {
  key: keyof Tweaks
  name: string
  min: number
  max: number
  /** Slider position to recipe value and back. */
  to: (at: number) => number
  from: (value: number) => number
  say: (value: number) => string
}
const share = {
  min: 0,
  max: 20,
  to: (at: number) => at / 20,
  from: (v: number) => Math.round(v * 20),
  say: percent,
}
const SLIDERS: Slider[] = [
  {
    key: 'pitch',
    name: 'Pitch',
    min: LIMITS.tweaks.pitch[0],
    max: LIMITS.tweaks.pitch[1],
    to: (at) => at,
    from: (v) => v,
    say: (v) => steps(v, 'higher', 'lower'),
  },
  {
    key: 'length',
    name: 'Length',
    min: -10,
    max: 10,
    to: (at) => Math.round(2 ** (at / 10) * 100) / 100,
    from: (v) => Math.round(Math.log2(v) * 10),
    say: (v) => (v === 1 ? 'As made' : `${v} times as long`),
  },
  {
    key: 'brightness',
    name: 'Brightness',
    min: -10,
    max: 10,
    to: (at) => at / 10,
    from: (v) => Math.round(v * 10),
    say: (v) => steps(Math.round(v * 10), 'brighter', 'duller'),
  },
  { key: 'roughness', name: 'Roughness', ...share },
  { key: 'wobble', name: 'Wobble', ...share },
  { key: 'echo', name: 'Echo', ...share },
]
const shown = SLIDERS.map((slider) => {
  const box = document.createElement('div')
  const label = document.createElement('label')
  const input = document.createElement('input')
  const output = document.createElement('output')
  input.type = 'range'
  input.id = `slider-${slider.key}`
  input.min = String(slider.min)
  input.max = String(slider.max)
  label.htmlFor = input.id
  label.append(slider.name)
  output.setAttribute('for', input.id)
  // The value is spoken with the slider, so the visible copy need not be announced as well.
  output.setAttribute('aria-live', 'off')
  label.append(output)
  box.append(label, input)
  find('sliders').append(box)
  input.addEventListener('input', () => slide(slider, slider.to(Number(input.value))))
  return { slider, input, output }
})

function show() {
  sound = render(now.recipe)
  find('title').textContent = `${now.name}, ${seconds()}`
  wave.setAttribute('aria-label', `Shape of the sound over ${seconds()}`)
  for (const { slider, input, output } of shown) {
    const value = now.recipe.tweaks[slider.key]
    input.value = String(slider.from(value))
    output.textContent = slider.say(value)
    input.setAttribute('aria-valuetext', slider.say(value))
  }
  undoButton.disabled = past.length === 0
  redoButton.disabled = future.length === 0
  draw()
}

// ---- Changing
let sliding: { key: string; at: number } | undefined
let soon: ReturnType<typeof setTimeout> | undefined

function change(next: Step, say = true) {
  past.push(now)
  if (past.length > 200) past.shift()
  future.length = 0
  now = next
  sliding = undefined
  clearTimeout(soon)
  show()
  if (say) {
    find('said').textContent = `${now.name}, ${seconds()}`
    play()
  }
}

/** Moving one slider is one undo step, however many places it passes through. */
function slide(slider: Slider, value: number) {
  const recipe = { ...now.recipe, tweaks: { ...now.recipe.tweaks, [slider.key]: value } }
  const time = performance.now()
  if (sliding?.key === slider.key && time - sliding.at < 1000) {
    now = { ...now, recipe }
    show()
  } else change({ ...now, recipe }, false)
  sliding = { key: slider.key, at: time }
  // Plays once the slider rests, not at every place on the way.
  clearTimeout(soon)
  soon = setTimeout(play, 180)
}

function travel(from: Step[], to: Step[], word: string) {
  const step = from.pop()
  if (!step) return
  to.push(now)
  now = step
  sliding = undefined
  clearTimeout(soon)
  // A button that turns off under the keyboard would drop the focus, so hand it to Play.
  const held = document.activeElement
  show()
  if (held instanceof HTMLButtonElement && held.disabled) playButton.focus()
  find('said').textContent = `${word}: ${now.name}, ${seconds()}`
  play()
}

for (const family of FAMILY_IDS) {
  const button = document.createElement('button')
  button.textContent = familyName(family)
  button.addEventListener('click', () =>
    change({ name: familyName(family), recipe: newSound(family, anySeed()) }),
  )
  find('families').append(button)
}
playButton.addEventListener('click', () => (playing && now.recipe.loop !== null ? stop() : play()))
find('more').addEventListener('click', () => change({ ...now, recipe: moreLikeThis(now.recipe, anySeed()) }))
find('reset').addEventListener('click', () =>
  change({ ...now, recipe: { ...now.recipe, tweaks: { ...NO_TWEAKS } } }),
)
undoButton.addEventListener('click', () => travel(past, future, 'Undone'))
redoButton.addEventListener('click', () => travel(future, past, 'Redone'))
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') stop()
  if (!(event.ctrlKey || event.metaKey) || event.altKey || event.key.toLowerCase() !== 'z') return
  event.preventDefault()
  if (event.shiftKey) travel(future, past, 'Redone')
  else travel(past, future, 'Undone')
})
find('save').addEventListener('click', () => {
  const link = document.createElement('a')
  const url = URL.createObjectURL(new Blob([encodeWav(sound.samples, sound.rate)], { type: 'audio/wav' }))
  link.href = url
  link.download = `${now.name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')}-${now.recipe.seed.toString(36)}.wav`
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
  find('said').textContent = `Saved ${link.download}`
})

// ---- The sample games
for (const game of new Set(GAME_SOUNDS.map((s) => s.game))) {
  const title = document.createElement('h3')
  title.textContent = game
  const list = document.createElement('ul')
  for (const { id, name, about } of GAME_SOUNDS.filter((s) => s.game === game)) {
    const row = document.createElement('li')
    const words = document.createElement('span')
    const small = document.createElement('small')
    small.textContent = about
    words.append(name, small)
    row.append(words)
    for (const entry of recipes.filter((r) => r.id === id)) {
      const parsed = parseRecipe(entry.recipe)
      if (!parsed.ok) continue
      const button = document.createElement('button')
      button.textContent = String(entry.take)
      button.setAttribute('aria-label', `${name} ${entry.take}`)
      button.addEventListener('click', () => {
        // Play is out of sight from down here, so the same button also stops a loop.
        if (playing?.loop && now.recipe === parsed.recipe) stop()
        else change({ name: `${name} ${entry.take}`, recipe: parsed.recipe })
      })
      row.append(button)
    }
    list.append(row)
  }
  find('list').append(title, list)
}

window.addEventListener('resize', draw)
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', draw)
show()
