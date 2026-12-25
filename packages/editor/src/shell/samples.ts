// "Take one apart" and "Finished games" on Home: games of ours, each opened as a copy. A finished one comes from its .knock file, which the
// build is given (samples-plugin.ts). Its words and its picture of 400 x 250 are here, under the name of that file.
import { PICTURES, WARDROBE } from '../things/index.ts'
import { type SampleFile, sizeWords } from './sample-facts.ts'
import type { StarterId } from './starters.ts'

/** Put in by the build, and not there in unit tests. */
declare const KNOCKABOUT_SAMPLES: readonly SampleFile[] | undefined

export interface Sample {
  name: string
  /** What is in it to learn from. Three short lines at most. */
  about: string
  picture: string | null
  /** 16 to 9, without a menu, for the top of Home. */
  wide?: string
  /** How large it is, for one that is fetched. */
  size?: string
  from: { start: StarterId } | SampleFile
  /** A large one, to be played. Whoever wants to learn begins with the others. */
  whole?: boolean
}
const inside = (svg: string) => svg.replace(/^<svg[^>]*>|<\/svg>$/g, '')
const drawn = (name: string) => inside(PICTURES.find((each) => each.name === name)?.svg ?? '')
const MOTH = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="90 20 400 250">${inside(WARDROBE.svg)}<g transform="translate(290 150) scale(1.5)">${drawn('Moth')}</g><g transform="translate(160 130)">${drawn('Jumper')}</g><g transform="translate(420 110)">${drawn('Jumper')}</g><g transform="translate(440 210)">${drawn('Mothball')}</g></svg>`,
)}`

/** In the order of Home: small ones first, because one learns from them. One that is not named here comes last. */
const FINISHED: Record<string, { about: string; picture: string; wide?: string; whole?: boolean }> = {
  'sock-sort': {
    about: 'A small game to begin with. Groups, carrying and a clock.',
    picture: new URL('./samples/sock-sort.png', import.meta.url).href,
  },
  'slush-sling': {
    about: 'For one or two players. Groups, throwing and a computer that plays.',
    picture: new URL('./samples/slush-sling.png', import.meta.url).href,
  },
  'cushion-hop': {
    about: 'Seen from the side: jumping, planks, a camera that follows.',
    picture: new URL('./samples/cushion-hop.png', import.meta.url).href,
  },
  'dew-and-done': {
    about: 'Seen from a corner: hopping on stones, a tortoise on a path.',
    picture: new URL('./samples/dew-and-done.png', import.meta.url).href,
  },
  'six-loose-bolts': {
    whole: true,
    about: 'Seen from a corner: a small robot, a depot of jammed machines, six bolts.',
    picture: new URL('./samples/six-loose-bolts.webp', import.meta.url).href,
    wide: new URL('./samples/six-loose-bolts-wide.webp', import.meta.url).href,
  },
  'the-ninth-loaf': {
    whole: true,
    about: 'A small village, a bakery, and eight loaves that have gone missing.',
    picture: new URL('./samples/the-ninth-loaf.webp', import.meta.url).href,
    wide: new URL('./samples/the-ninth-loaf-wide.webp', import.meta.url).href,
  },
  'keep-them-honest': {
    whole: true,
    about: 'American football, with a playbook and big hits.',
    picture: new URL('./samples/keep-them-honest.webp', import.meta.url).href,
    wide: new URL('./samples/keep-them-honest-wide.webp', import.meta.url).href,
  },
}
/** The name of its file, without the ending. */
export const slugOf = ({ file }: SampleFile) => file.replace(/^.*\/|\.knock$/g, '')
const ORDER = Object.keys(FINISHED)
const placeOf = (file: SampleFile) => {
  const at = ORDER.indexOf(slugOf(file))
  return at < 0 ? ORDER.length : at
}
export const inOrder = (files: readonly SampleFile[]) => files.toSorted((a, b) => placeOf(a) - placeOf(b))
const finished = (from: SampleFile): Sample => {
  const known = FINISHED[slugOf(from)]
  const by = from.by.length > 0 ? `With work by ${from.by.join(', ')}.` : ''
  return {
    name: from.title,
    about: [known?.about, by].filter(Boolean).join(' '),
    picture: known?.picture ?? null,
    ...(known?.wide ? { wide: known.wide } : {}),
    size: sizeWords(from),
    whole: known?.whole ?? false,
    from,
  }
}
export const SAMPLES: readonly Sample[] = [
  {
    name: 'Moth Supper',
    about: 'One scene, from above. Touching, scoring and an ending.',
    picture: MOTH,
    from: { start: 'moth' },
  },
  ...inOrder(typeof KNOCKABOUT_SAMPLES === 'undefined' ? [] : KNOCKABOUT_SAMPLES).map(finished),
]
