// Writes the shipped sounds: recipes, WAV files and the licence record docs/spec/05 section 6 asks for.
//   node scripts/make-game-sounds.ts           renders game-sounds/recipes.json again
//   node scripts/make-game-sounds.ts --invent  first replaces the recipes with new ones from the ideas
// Without --invent, a recipe changed by hand in recipes.json is kept.
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { GAME_SOUNDS, gameRecipes } from '../src/game-sounds.ts'
import { measure } from '../src/measure.ts'
import { parseRecipe } from '../src/recipe.ts'
import { render } from '../src/render.ts'
import { encodeWav } from '../src/wav.ts'

const folder = fileURLToPath(new URL('../game-sounds/', import.meta.url))
const json = (value: unknown) => `${JSON.stringify(value, null, 2)}\n`
const list = `${folder}recipes.json`
if (process.argv.includes('--invent') || !existsSync(list)) {
  mkdirSync(folder, { recursive: true })
  writeFileSync(list, json(gameRecipes()))
}

rmSync(`${folder}wav`, { recursive: true, force: true })
mkdirSync(`${folder}wav`, { recursive: true })
const entries = JSON.parse(readFileSync(list, 'utf8')) as { id: string; take: number; recipe: unknown }[]
const places = (x: number, n: number) => Number(x.toFixed(n))
const items = entries.map(({ id, take, recipe }) => {
  const about = GAME_SOUNDS.find((s) => s.id === id)
  const parsed = parseRecipe(recipe)
  if (!about || !parsed.ok)
    throw new Error(`${id} ${take}: ${parsed.ok ? 'not in the list' : parsed.problems.join('; ')}`)
  const { samples, rate } = render(parsed.recipe)
  const wav = encodeWav(samples, rate)
  const file = `wav/${id}-${take}.wav`
  writeFileSync(folder + file, wav)
  const m = measure(samples)
  const seconds = samples.length / rate
  return {
    id: `${id}-${take}`,
    revision: 1,
    kind: 'sound',
    name: `${about.name} ${take}`,
    description: about.about,
    game: about.game,
    pack: 'knockabout-made-sounds',
    files: [{ from: file, sha256: createHash('sha256').update(wav).digest('hex'), bytes: wav.length }],
    audio: { seconds, ...(parsed.recipe.loop === null ? {} : { loopStart: 0, loopEnd: seconds }), gainDb: 0 },
    measured: {
      peakDbfs: places(m.peak, 1),
      loudnessLufs: places(m.loudness, 1),
      centreHertz: Math.round(m.centre),
      centreFirstThird: Math.round(m.centreStart),
      centreLastThird: Math.round(m.centreEnd),
    },
  }
})
writeFileSync(
  `${folder}record.json`,
  json({
    pack: {
      id: 'knockabout-made-sounds',
      title: 'Knockabout made sounds',
      author: { name: 'Knockabout contributors', url: '' },
      sourceUrl: '',
      licence: 'CC0-1.0',
      licenceUrl: 'https://creativecommons.org/publicdomain/zero/1.0/',
      evidence: {
        quote:
          'Made for Knockabout from recipes.json by packages/soundmaker. No recording or outside preset was used. Released under CC0 1.0.',
        checkedOn: '2026-12-24',
      },
      authorship: 'original',
      ai: 'disclosed',
      aiNote:
        'The recipes and the synthesiser code were written by an AI coding agent. The sounds are plain synthesis, not the output of an audio model.',
      status: 'active',
      statusNote:
        'The project owner listened and approved these on 24 December 2026, except rain takes 2 and 3, which were not played. Use rain take 1.',
    },
    items,
  }),
)
console.log(`${items.length} sounds written to ${folder}`)
