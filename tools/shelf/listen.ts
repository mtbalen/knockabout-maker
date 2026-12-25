// node tools/shelf/listen.ts folder
// A page with the tracks that are seen first and the likeliest sounds, to say yes or no to on a phone. What it copies out
// goes into shelf/heard.json. Each sound is a file of its own, played by an ordinary <audio>: an iPhone plays that.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { encodeWav, type Recipe, render } from '@knockabout/soundmaker'
import { type Library, MOODS, pathOf } from '../../packages/editor/src/shelf/library.ts'
import { OWN } from './src/recipes.ts'
import type { Heard } from './src/sounds.ts'

const [out] = process.argv.slice(2)
if (!out) {
  console.error('node tools/shelf/listen.ts folder')
  process.exit(2)
}
/** Of each mood, as many as are seen first. */
const FIRST = 3
/** What a first game is likeliest to use. */
const LIKELY = [
  ...['jump', 'boing', 'land', 'step-grass', 'step-stone', 'hit', 'punch', 'bonk', 'glass-smash', 'crumble'],
  ...['coin', 'gem', 'heart', 'key', 'power-blip', 'extra-life', 'gulp', 'door', 'door-locked', 'unlock'],
  ...['chest-opens', 'pew', 'cannon', 'boom', 'big-boom', 'sword-clash', 'swing', 'click', 'no', 'alarm'],
  ...[
    'win',
    'lose',
    'level-up',
    'game-over',
    'tada',
    'little-spell',
    'teleport',
    'splash',
    'thunder',
    'engine-car',
  ],
]
const shelf = fileURLToPath(new URL('../../shelf/', import.meta.url))
const read = <T>(path: string) => JSON.parse(readFileSync(join(shelf, path), 'utf8')) as T
const { music, sounds } = read<Library>('built/now/library.json')
const { yes, waiting } = read<Heard>('heard.json')

mkdirSync(join(out, 'sounds'), { recursive: true })
let bytes = 0
const write = (name: string, what: Uint8Array) => {
  writeFileSync(join(out, 'sounds', name), what)
  bytes += what.length
  return `sounds/${name}`
}
const wavOf = (id: string, recipe: Recipe) => {
  const { samples, rate } = render(recipe)
  return write(`${id}.wav`, encodeWav(samples, rate))
}
const fileOf = (id: string, file: Parameters<typeof pathOf>[0]) =>
  write(`${id}.${file.ext}`, readFileSync(join(shelf, 'built', pathOf(file).slice('shelf/'.length))))
const list = [
  ...OWN.filter(({ id }) => waiting.includes(`sound:${id}`) && !yes.includes(`sound:${id}`)).map((each) => ({
    ...{ id: each.id, name: each.name, about: each.about, part: 'Made by us, not used yet', kind: 'sound' },
    file: wavOf(each.id, each.recipe),
  })),
  ...LIKELY.map((id) => {
    const each = sounds.find((sound) => sound.id === id)
    if (!each) throw new Error(`There is no sound ${id}.`)
    return {
      ...{ id, name: each.name, about: each.about, part: each.group, kind: 'sound' },
      file: 'file' in each ? fileOf(id, each.file) : wavOf(id, each.recipe),
    }
  }),
  ...MOODS.flatMap(([mood]) => music.filter((each) => each.mood === mood).slice(0, FIRST)).map((each) => ({
    ...{ id: each.id, name: each.name, about: each.about, part: each.mood, kind: 'music' },
    file: fileOf(each.id, each.file),
  })),
]
// Sounds are over in a moment; of a track one needs some fifteen seconds.
const minutes = Math.ceil(
  (list.filter(({ kind }) => kind === 'sound').length * 4 +
    list.filter(({ kind }) => kind === 'music').length * 15) /
    60,
)
const html = `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Knockabout: yes or no to music and sounds</title>
<style>
:root { color-scheme: light dark; --ink: #14231e; --paper: #edf2f0; --card: #fff; --line: #b9c7c1; --main: #0f6b52 }
@media (prefers-color-scheme: dark) { :root { --ink: #e8f0ec; --paper: #14231e; --card: #1f332c; --line: #48635a; --main: #2f9c7b } }
* { box-sizing: border-box }
body { margin: 0 auto; max-width: 34rem; padding: 1rem 1rem 3rem; font: 1.05rem/1.45 system-ui, sans-serif; color: var(--ink); background: var(--paper) }
h1 { font-size: 1.3rem; margin: 0 0 .4rem }
p { margin: .4rem 0 }
button, select, textarea { font: inherit; color: inherit; border: 1px solid var(--line); border-radius: .7rem; background: var(--card); min-height: 3rem; padding: .3rem .9rem }
button[aria-pressed=true] { background: var(--main); color: #fff; border-color: var(--main) }
.row { display: flex; gap: .6rem; flex-wrap: wrap; margin: .7rem 0 }
.row > * { flex: 1 1 0 }
.card { background: var(--card); border: 1px solid var(--line); border-radius: 1rem; padding: 1rem; margin: .8rem 0 }
.name { font-size: 1.6rem; font-weight: 700; margin: 0 }
.big { min-height: 4.2rem; font-size: 1.3rem; font-weight: 700 }
.yes { background: #1c7c4c; color: #fff; border-color: #1c7c4c } .no { background: #a83232; color: #fff; border-color: #a83232 }
[hidden] { display: none !important }
.bar { height: .5rem; background: var(--line); border-radius: 1rem; overflow: hidden } .bar i { display: block; height: 100%; width: 0; background: var(--main) }
textarea { width: 100%; min-height: 8rem; padding: .7rem }
:focus-visible { outline: 3px solid #e08a00; outline-offset: 2px }
</style>
<h1>Yes or no?</h1>
<p><b>This takes about ${minutes} minutes</b>, and you can stop at any time. Nobody has listened to these yet: they were chosen by measuring. Your answers stay on this phone until you copy them.</p>
<div class="row" id="kinds"></div>
<main class="card" aria-live="polite">
  <p id="where"></p>
  <p class="name" id="name"></p>
  <p id="about"></p>
  <div class="bar" aria-hidden="true"><i id="done"></i></div>
  <div class="row"><button id="play">Play</button></div>
  <div class="row"><button class="big no" id="no">No</button><button class="big yes" id="yes">Yes</button></div>
  <div class="row" id="moods"><label>Better as <select id="mood"></select></label></div>
  <div class="row"><button id="back">Back</button><button id="skip">Later</button></div>
</main>
<div class="card">
  <p id="sum"></p>
  <div class="row"><button id="copy">Copy my answers</button></div>
  <textarea id="text" readonly aria-label="My answers"></textarea>
</div>
<script>
const LIST = ${JSON.stringify(list)}
const MOODS = ${JSON.stringify(MOODS)}
const KEY = 'knockabout-heard'
const $ = (id) => document.getElementById(id)
let said = {}
try { said = JSON.parse(localStorage.getItem(KEY)) || {} } catch {}
let kind = 'sound', at = 0
const audio = new Audio()
const some = () => LIST.filter((x) => x.kind === kind)
const keyOf = (x) => x.kind + ':' + x.id
const answer = (x) => said[keyOf(x)] || {}
const shows = () => { $('play').textContent = audio.paused ? 'Play' : 'Stop' }
for (const each of ['play', 'pause', 'ended']) audio.addEventListener(each, shows)
audio.onerror = () => { if (audio.src) $('about').textContent = 'This one could not be fetched.' }
function stop() { audio.pause(); shows() }
function play() {
  audio.src = some()[at].file
  audio.play().catch((error) => { if (error.name !== 'AbortError') $('about').textContent = 'Press Play once more.' })
}
function draw() {
  const all = some(), x = all[at]
  $('kinds').replaceChildren(...['sound', 'music'].map((k) => {
    const b = document.createElement('button')
    b.textContent = (k === 'music' ? 'Music' : 'Sounds') + ' ' + LIST.filter((y) => y.kind === k && answer(y).is).length + '/' + LIST.filter((y) => y.kind === k).length
    b.setAttribute('aria-pressed', k === kind)
    b.onclick = () => { stop(); kind = k; at = Math.max(0, some().findIndex((y) => !answer(y).is)); draw() }
    return b
  }))
  $('where').textContent = (at + 1) + ' of ' + all.length + ' · ' + (kind === 'music' ? MOODS.find(([m]) => m === x.part)[1] : x.part) + (answer(x).is ? ' · you said ' + answer(x).is : '')
  $('name').textContent = x.name
  $('about').textContent = x.about
  $('moods').hidden = kind !== 'music'
  $('mood').replaceChildren(...MOODS.map(([id, words]) => new Option(words, id, false, id === (answer(x).mood || x.part))))
  const heard = LIST.filter((y) => answer(y).is)
  const no = heard.filter((y) => answer(y).is === 'no').length
  $('sum').textContent = heard.length === 0 ? 'No answers yet.' : heard.length - no + ' yes, ' + no + ' no.'
  const of = (is) => LIST.filter((y) => answer(y).is === is).map(keyOf)
  const mood = Object.fromEntries(LIST.filter((y) => answer(y).mood).map((y) => [y.id, answer(y).mood]))
  $('text').value = JSON.stringify({ yes: of('yes'), no: of('no'), mood }, null, 1)
}
function keep(x, more) { said[keyOf(x)] = { ...answer(x), ...more }; try { localStorage.setItem(KEY, JSON.stringify(said)) } catch {} }
function go(by) { const n = some().length; stop(); at = (at + by + n) % n; draw(); play() }
$('play').onclick = () => (audio.paused ? play() : stop())
$('yes').onclick = () => { keep(some()[at], { is: 'yes' }); go(1) }
$('no').onclick = () => { keep(some()[at], { is: 'no' }); go(1) }
$('skip').onclick = () => go(1)
$('back').onclick = () => go(-1)
$('mood').onchange = () => { keep(some()[at], { mood: $('mood').value }); draw() }
$('copy').onclick = async () => {
  $('text').select()
  try { await navigator.clipboard.writeText($('text').value); $('copy').textContent = 'Copied' } catch { $('copy').textContent = 'Select the text below and copy it' }
}
setInterval(() => { $('done').style.width = audio.duration ? (audio.currentTime / audio.duration) * 100 + '%' : '0' }, 200)
at = Math.max(0, some().findIndex((y) => !answer(y).is))
draw()
</script>
</html>
`
writeFileSync(join(out, 'index.html'), html)
console.log(`${list.length} to hear, about ${minutes} minutes, ${(bytes / 1e6).toFixed(1)} MB in ${out}`)
