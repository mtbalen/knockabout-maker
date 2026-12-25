// How children say what their game does: "the dragon chases the knight", "the cake makes the knight fast", "the knight
// hides behind trees", "knight wins". None of these is an event, so each becomes what it takes: a trait, a touch with
// what it does, a touch for as long as it lasts, or only the second half of a rule. Every part is read by the reader
// that reads typed steps, and must be certain by itself.
import {
  type Rule,
  type SettingData,
  type Thing,
  type ThingId,
  TRAITS,
  type TraitType,
} from '@knockabout/model'
import { compose } from './both.ts'
import { certain, knownIn, type Option, type PickContext, pickContext, searchPhrases } from './phrases.ts'
import { isEmptyRule } from './rule-edits.ts'

const bare = (text: string) =>
  text
    .trim()
    .replace(/[.!]+$/, '')
    .replace(/\b(?:the|my|a|an|every|all|some) /gi, '')
const asks = (context: PickContext, side: 'when' | 'do') =>
  pickContext(context.reading, side, { ...context.rule, when: [], do: [] } as Rule)

// ---- Always so: a trait

/** Hunting from anywhere, not only once it is near: nobody who says "chases" thinks of a distance. */
const WIDE: Record<string, SettingData> = { range: 0 }
function always(context: PickContext, typed: string): Option | null {
  const [best] = searchPhrases(asks(context, 'do'), typed)
  const chosen = best?.chosen
  if (chosen?.kind === 'already') return best ?? null
  if (chosen?.kind !== 'step') return null
  const { things } = context.reading.index
  const { who, trait, setting, to } = chosen.with as {
    who?: { ref: string }
    trait?: TraitType
    setting?: string
    to?: SettingData
  }
  const thing = things.get(who?.ref ?? '')
  if (!thing || !trait) return null
  const has = thing.traits.find(({ type }) => type === trait)
  if (chosen.word === 'trait.set') {
    // "The knight is fast": how fast it is from the start. Something that happens says so: "goes faster".
    if (
      !has?.on ||
      !setting ||
      typeof to === 'object' ||
      !/\b(?:is|are|moves?|walks?|runs?|flies|swims?)\b/i.test(typed)
    )
      return null
    const words = `${TRAITS[trait].name}: ${setting === 'topSpeed' ? 'top speed' : setting} ${to}`
    return option(thing, trait, { [setting]: to as SettingData }, words, has.settings[setting] === to)
  }
  if (chosen.word !== 'trait.on') return null
  const asked = Object.fromEntries(
    (chosen.more ?? []).flatMap(({ with: more }) =>
      typeof more.setting === 'string' ? [[more.setting, more.to as SettingData]] : [],
    ),
  )
  const need = chosen.need?.kind === 'trait' ? (chosen.need.settings ?? {}) : {}
  const settings = { ...need, ...asked, ...(trait === 'chaser' ? WIDE : {}) }
  const target = things.get(String(settings.target ?? has?.settings.target ?? ''))
  const isAway = (settings.mode ?? has?.settings.mode) === 'away'
  const words = `${TRAITS[trait].name}${target ? `, ${isAway ? 'away from' : 'towards'} ${target.name}` : ''}`
  const isSo =
    has?.on === true && Object.keys({ ...need, ...asked }).every((key) => has.settings[key] === settings[key])
  return option(thing, trait, settings, words, isSo)
}
function option(
  thing: Thing,
  trait: TraitType,
  settings: Record<string, SettingData>,
  words: string,
  isSo: boolean,
): Option {
  const name = { text: thing.name, thing: thing.id }
  return isSo
    ? {
        key: `already ${thing.id}`,
        text: `${thing.name} has this already: ${words}`,
        pieces: [name, { text: ` has this already: ${words}` }],
        hint: 'see its settings',
        chosen: { kind: 'already', thing: thing.id, trait },
      }
    : {
        key: `always ${thing.id} ${trait}`,
        text: `Always: ${thing.name}: ${words}`,
        pieces: [{ text: 'Always: ' }, name, { text: `: ${words}` }],
        hint: `this changes ${thing.name}, and needs no rule`,
        chosen: { kind: 'always', thing: thing.id, trait, settings, words },
      }
}
// ---- One Thing does something to another: a touch

const HURTS = /^(?:kills?|hurts?|eats?|bites?|stings?|burns?|destroys?|attacks?|zaps?)$/
const MOVES = (thing: Thing) =>
  thing.traits.some(
    ({ type, on }) => on && (TRAITS[type].mover || type === 'solid' || type === 'oneWayLedge'),
  )
interface Deed {
  giver: Thing
  taker: Thing
  effect: string[]
  isTaken: boolean
}
function deedOf(context: PickContext, text: string): Deed | null {
  const known = knownIn(asks(context, 'when'))
  const [, first = '', verb = '', rest = ''] =
    /^(.+?) (makes?|gives?|heals?|slows?|speeds up|is worth|are worth|costs?|takes?|kills?|hurts?|eats?|bites?|stings?|burns?|destroys?|attacks?|zaps?)(?: (.*))?$/i.exec(
      text,
    ) ?? []
  const giver = known.thing(first)
  if (giver?.kind !== 'picture') return null
  // Whom it is about: the first name in the rest, or else whoever is played.
  const words = rest.split(/\s+/).filter(Boolean)
  let taker = known.player
  let left = rest
  for (let n = Math.min(3, words.length); n > 0; n--) {
    const said = words.slice(0, n).join(' ')
    const found =
      known.thing(said) ?? (/^(?:me|you|him|her|us|player)$/i.test(said) ? known.player : undefined)
    if (found?.kind !== 'picture') continue
    taker = found
    left = words.slice(n).join(' ')
    break
  }
  if (!taker || taker === giver) return null
  const isPlayed = taker === known.player
  const verb1 = verb.toLowerCase()
  const lives = known.value('lives')
  const own = (() => {
    if (/^make/.test(verb1))
      return /^(?:win|lose)$/i.test(left) ? `${left} the game` : left && `make ${taker.name} ${left}`
    if (/^(?:give|is worth|are worth)/.test(verb1)) return left && `add ${left}`
    if (/^heal/.test(verb1)) return 'add 1 to lives'
    if (/^slow/.test(verb1)) return `make ${taker.name} slower`
    if (/^speed/.test(verb1)) return `make ${taker.name} faster`
    if (/^(?:cost|take)/.test(verb1)) return left && `take ${left.replace(/ away$/, '')}`
    if (!HURTS.test(verb1) || left !== '') return ''
    return !isPlayed
      ? `remove ${taker.name}`
      : /^(?:hurt|bite|sting|burn)/.test(verb1) && lives
        ? `take 1 from ${lives}`
        : 'lose the game'
  })()
  if (!own) return null
  const isGift =
    /^(?:give|is worth|are worth|heal|speed)/.test(verb1) ||
    /\b(?:fast(?:er)?|quick(?:er)?|bigger|strong(?:er)?|win)\b/i.test(left)
  return { giver, taker, effect: [own], isTaken: isGift && !MOVES(giver) }
}
function deeds(context: PickContext, text: string): Option[] {
  const deed = deedOf(context, text)
  if (!deed) return []
  const { giver, taker, effect, isTaken } = deed
  const touch = `${taker.name} touches ${giver.name}`
  const stays = compose(context, [touch], effect)
  // What ends the game needs nothing more.
  const ends = stays?.text.includes('end the game')
  const taken = ends ? null : compose(context, [touch], [...effect, `remove ${giver.name}`])
  return (isTaken ? [taken, stays] : [stays, taken]).filter((each) => each !== null)
}

// ---- For as long as it lasts

function lasting(context: PickContext, text: string): Option | null {
  const [, who = '', where = ''] =
    /^(.+?) (?:hides?|is hidden|is invisible|disappears?|can hide)(?: itself| himself| herself)? (?:behind|under|in|inside|at|near|on|beneath) (.+)$/i.exec(
      text,
    ) ?? []
  const known = knownIn(asks(context, 'when'))
  const [one, other] = [known.thing(who), known.thing(where)]
  if (!one || !other || one === other) return null
  return compose(context, [`${one.name} touches ${other.name}`], [`hide ${one.name}`], true)
}

// ---- Only how it ends

function ending(context: PickContext, text: string): Option | null {
  const known = knownIn(asks(context, 'do'))
  const [, who = '', how = ''] =
    /^(.+?) (?:has |have |is )?(wins?|won|loses?|lost|dies|died|dead|dying)(?: game)?$/i.exec(text) ?? []
  const thing = known.thing(who)
  const isPlayed = thing === undefined ? /^(?:i|you|we|player)$/i.test(who) : thing === known.player
  if (!thing && !isPlayed) return null
  const isWon = /^w/i.test(how)
  // "The dragon dies" is not how the game ends.
  if (!isPlayed && !isWon) return null
  return compose(context, [], [isWon === isPlayed ? 'win the game' : 'lose the game'])
}

/** What a sentence that is no event asks for as a whole. The likeliest first. */
export function spokenWhole(context: PickContext, typed: string): Option[] {
  if (!isEmptyRule(context.rule) || typed.trim().split(/\s+/).length > 14) return []
  const text = bare(typed)
  // How it ends comes first: "knight wins" could also be read as the reason why somebody has won.
  const end = ending(context, text)
  if (end) return [end]
  if (certain(context, typed) && !/\b(?:is|are) (?:very |really )?(?:fast|slow|quick)\b/i.test(typed))
    return []
  const long = lasting(context, text)
  if (long) return [long]
  const done = deeds(context, text)
  if (done.length > 0) return done
  const so = context.side === 'when' ? always(context, typed) : null
  return so ? [so] : []
}

// ---- Why the game ends

const GOALS =
  /\b(?:flag|goal|finish|exit|door|home|house|castle|trophy|cup|treasure|chest|crown|star|portal|castle)\b/i
/** For "When?" above an ending: what in this scene may well be the cause. Offered, never written unasked. */
export function likelyCauses(context: PickContext): Option[] {
  const { rule, side, reading } = context
  const end = rule.do.find(({ act }) => act === 'game.end')
  if (side !== 'when' || !end || !rule.when.every((step) => 'test' in step && !step.test)) return []
  const known = knownIn(context)
  const { player } = known
  const scene = reading.project.scenes.find(({ id }) => id === reading.book)
  const here = new Map<ThingId, number>()
  for (const { thing } of scene?.copies ?? []) here.set(thing, (here.get(thing) ?? 0) + 1)
  const things = reading.project.things.filter(
    ({ id, kind }) => kind === 'picture' && here.has(id) && id !== player?.id,
  )
  const isHunter = (thing: Thing) => thing.traits.some(({ type, on }) => on && type === 'chaser')
  const says =
    end.with.result === 'won'
      ? [
          ...things
            .filter(({ name }) => GOALS.test(name))
            .map(({ name }) => player && `${player.name} touches ${name}`),
          ...things
            .filter((thing) => (here.get(thing.id) ?? 0) > 1 && !MOVES(thing))
            .map(({ name }) => `there is no ${name} left`),
        ]
      : [
          ...things.filter(isHunter).map(({ name }) => player && `${name} touches ${player.name}`),
          known.value('lives') && `${known.value('lives')} is 0`,
        ]
  return (
    says
      .flatMap((say) => (say ? (certain(context, say) ?? []) : []))
      // A Value that is not there yet is no obvious cause.
      .filter(({ chosen }) => chosen.kind === 'step')
      .slice(0, 3)
  )
}
