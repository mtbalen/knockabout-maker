// Brings the game's pictures, sounds and music into this folder, from where they were made. Run it only when they
// change: `node examples/the-ninth-loaf/fetch-art.ts <assets-src folder>`, and then paint.ts for the light.
import { execFileSync } from 'node:child_process'
import { fetchInto } from '../shared/fetch.ts'

const ART = 'examples/the-ninth-loaf/art'
const { pictures, sounds, music, done } = fetchInto(import.meta.dirname, ART)
const drawn = execFileSync('git', ['ls-tree', '--name-only', 'art', `${ART}/`], {
  cwd: `${import.meta.dirname}/../..`,
})
  .toString()
  .split('\n')
  .filter((path) => path.endsWith('.png'))
  .map((path) => path.slice(ART.length + 1, -4))
/** The face that a person has as a rule. The others belong to Things of their own: see things.ts. */
const FACES = {
  'juno-portrait': 'juno-portrait-calm',
  'bram-portrait': 'bram-portrait-grumpy',
  'orla-portrait': 'orla-portrait-composed',
  'ansel-portrait': 'ansel-portrait-tired',
  'pip-portrait': 'pip-portrait-sure',
  'dot-portrait': 'dot-portrait-knowing',
  'wilf-portrait': 'wilf-portrait-blank',
}
const UNUSED = [...Object.values(FACES), 'tiles-ground', 'juno-portrait-surprised', 'juno-portrait-worried']
if (drawn.length > 0)
  pictures(
    drawn.filter((name) => !UNUSED.includes(name)),
    FACES,
  )
sounds(['clunk', 'scrape', 'gate-grind', 'bun-munch', 'drip'])

// All at about −21 LUFS, so that no scene is louder than another and people can be heard: measured with ebur128.
const theme = (folder: string, n: number, volume: number) => ({
  ...{ name: `Theme ${n}`, from: 'superpowers', file: `${folder}/theme-${n}.ogg` },
  mix: `[0]volume=${volume}`,
})
music('title', theme('medieval-fantasy/music', 2, 1.6))
music('village', theme('ninja-adventure/musics', 18, 0.63))
music('cellar', theme('ninja-adventure/musics', 12, 0.5))
music('morning-1', theme('ninja-adventure/musics', 11, 0.45))
music('morning-2', theme('ninja-adventure/musics', 7, 1.4))
music('morning-3', theme('ninja-adventure/musics', 1, 0.37))
done()
