// Brings the game's pictures, sounds and music into this folder, from where they were made. Run it only when they
// change: `node examples/six-loose-bolts/fetch-art.ts <assets-src folder>`.
import { fetchInto } from '../shared/fetch.ts'

const PICTURES =
  `baler-open baler-shut bolt button-down button-over button-up cell crate display-bolt display-cell display-no-bolt
  display-no-cell display-panel edge-bolt edge-machine exit flinger-fling flinger-ready floor floor-broken-a floor-broken-b floor-dirt
  floor-paved loose-bolt magpie-carrying magpie-fly mark-bay mark-chalk mark-drain mark-light mark-swarf mark-tracks
  morning-picture pallet shift-sign shutter-closed shutter-open shutter-opening spark sweeper-roll tansy-fire tansy-fire-empty
  tansy-hurt tansy-idle tansy-idle-empty tansy-roll tansy-roll-empty title-name title-picture wall wall-near washer`
    .trim()
    .split(/\s+/)
const SOUNDS = ['shutter', 'baler-grind', 'hiss', 'charge', 'clunk', 'scrape', 'whistle-short', 'squelch']

const { pictures, combine, sounds, music, done } = fetchInto(
  import.meta.dirname,
  'examples/six-loose-bolts/art',
)
pictures(PICTURES)
// Tiles. The runtime wants the lowest point of a square at the middle of the bottom edge, and all tiles in one picture.
// The pictures are 1 unit wider than their square on each side: a floor loses that, because the runtime adds its own.
const FLOORS = ['floor', 'floor-paved', 'floor-broken-a', 'floor-broken-b', 'floor-dirt']
const cut = FLOORS.map((_, i) => `[${i}]crop=256:128:4:4[f${i}]`).join(';')
const all = FLOORS.map((_, i) => `[f${i}]`).join('')
combine('tiles-floor', FLOORS, `${cut};${all}hstack=inputs=${FLOORS.length}`, [256 * FLOORS.length, 128])
combine('tiles-wall', ['wall'], 'crop=264:452:0:0', [264, 452])
combine('tiles-wall-near', ['wall-near'], 'crop=264:164:0:0', [264, 164])
sounds(SOUNDS)
// At 60 in 100, so that the sounds of the fight stand out: a project cannot say how loud its music is.
const theme = (n: number) => ({
  ...{ name: `Theme ${n}`, from: 'superpowers', file: `top-down-shooter/music/theme-${n}.ogg` },
  mix: '[0]volume=0.6',
})
music('yard', theme(1), 'record')
music('press', theme(2))
music('morning', theme(3))
done()
