// The gist of a sentence whose build nobody foresaw: whom it names, and which idea its words point to, in any order and
// roughly spelt. Then every word is accounted for, by a name, by that one idea, by a number, or as a small word that
// changes nothing. If none is left over, and no other meaning explains as much, the sentence is understood. "Yummy the
// apple goes away" leaves "yummy", so removing the Apple is only offered, and the box can say which word it does not know.
import { pluralOf } from '../shell/ui/count.ts'
import type { Learnt } from './learner.ts'
import { placeOf, slip, soundOf } from './spelling.ts'

const list = (words: string) => words.split(' ')
/** Ideas, and words that point to them. The first letters are enough where a word ends in "*". */
const IDEAS = {
  press: list('press* push* click* clic* tap* hit poke* use hold* type*'),
  mouse: list('mouse pointer cursor finger'),
  over: list('over on above top hover*'),
  near: list('near* close* next almost beside around nearby approach* neighbo* vicinity alongside'),
  far: list('far away'),
  leave: list('out outside off leave* left exit* escape* away gone past beyond wander*'),
  still: list('stop* quit* cease* still stay* stand* wait* freeze* rest* halt* idle motionless'),
  move: list('move* budg* scoot* slide* moving walk* run* go goes going'),
  none: list(
    'no none nothing empty finish* gone zero without end* disappear* dead over all lost out used wiped eaten gobbl* collected taken',
  ),
  not: list("not no never don't doesn't isn't aren't hasn't haven't dont doesnt isnt cant can't without"),
  begin: list('start* begin* began open* load*'),
  place: list('scene level game stage room screen'),
  seconds: list('second seconds sec secs'),
  minutes: list('minute minutes min mins'),
  every: list('every each repeat* again'),
  more: list('more above over bigger greater higher past beyond exceed* surpass*'),
  less: list('less below under smaller fewer lower'),
  win: list('win wins won winning winner winners victory champion hooray triumph* beat*'),
  lose: list('lose* loser losing lost loose* fail* defeat* toast doomed'),
  again: list('again agen restart* retry repeat* redo reset* over'),
  next: list('next following'),
  take: list(
    'take* minus less lose* lost remove* subtract* down away off fewer decrease* reduce* drop* deduct* dock* knock* cost* steal* cut*',
  ),
  add: list(
    'add* plus more give* gain* get* up win* extra bonus increase* put award* reward* grant* earn* hand*',
  ),
  zero: list('zero nothing none empty reset* clear*'),
  end: list('stop* off no silence quiet* mute* end* finish* shut without shush* hush* kill* cut*'),
  music: list('music song tune melody'),
  play: list('play* sound* noise* hear let'),
  write: list('write* say* tell* text words sentence print* message* speak* shout* yell* scream* announce*'),
  hide: list('hide* hidden invisible unseen cover* secret conceal*'),
  show: list('show* visible appear* see seen reveal* display* uncover* unhide*'),
  remove: list(
    'remove* delete* disappear* gone away kill* destroy* die dies dead vanish* erase* eat* eaten eats bye pop* rid quit* nuke* zap* poof eliminat* obliterat* trash* wipe* banish* ditch* dump*',
  ),
  create: list(
    'new another nuther anuther create* more add* come* spawn* extra lots many bring* put summon* generat* conjur*',
  ),
  bigger: list(
    'big* great* grow* huge ginorm* gigantic humong* large* giant enormous fat* massive expand* enlarg* inflat* swell*',
  ),
  smaller: list('small* tiny teeny little shrink* mini wee short*'),
  faster: list('fast* quick* speed* hurry zoom* accelerat* rapid*'),
  slower: list('slow*'),
  spin: list('spin* round around turn* rotate* circle* twirl* roll* dizzy twist* whirl* swirl* revolv*'),
  jump: list('jump* hop* bounce* leap*'),
  follow: list('follow* chase* after hunt* catch* attack* behind get* pursu* stalk* hound*'),
  flee: list('flee* escape* afraid scared avoid*'),
  shoot: list(
    'shoot* throw* fire* launch* kick* fly* flies fling* flung hurl* toss* chuck* yeet* blast* propel* lob* catapult* whizz*',
  ),
  home: list('home back return* begin* began start* beginning first origin* original'),
} as const
type Idea = keyof typeof IDEAS
const SMALL: Readonly<Record<string, string>> = {
  u: 'you',
  ur: 'your',
  r: 'are',
  gos: 'goes',
  lvl: 'level',
  lvls: 'level',
  wen: 'when',
  wich: 'which',
  dosnt: "doesn't",
  dont: "don't",
  hunderd: '100',
  hundred: '100',
  hundreds: '100',
  gimme: 'give',
  outta: 'out',
  rite: 'right',
  msg: 'message',
  evry: 'every',
  da: 'the',
  n: 'and',
  wanna: 'want',
  gonna: 'going',
}
const NUMBERS = list(
  'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty',
)
const TENS: Readonly<Record<string, string>> = {
  thirty: '30',
  forty: '40',
  fifty: '50',
  sixty: '60',
  hundred: '100',
}
/** Words that change nothing, wherever they stand. What turns a sentence round, joins two or sets a limit is not here. */
const SMALL_WORDS = new Set(
  list(
    'the a an this that these those my your his her its our their i you we he she it they me him them us is are am be been being was were will would shall should must can could may might do does did done has have had having of to at in into on onto from by with for as so oh ooh yay yeah hey wow please thanks just now then really very much quite too also here there who which what where whose make makes made making let lets get gets got getting put puts want wants need needs like got going gonna when if whenever once time moment case happens happen soon after be bit little thing one ones own self itself himself herself some any anymore more pls plz thx always must nearly',
  ),
)
/** Words that go with an idea and say nothing beside it: "pass 30 seconds from the begin". */
const BESIDE: Partial<Record<Idea, readonly string[]>> = {
  press: list(
    'button key keyboard mouse finger pointer screen somebody someone player user letter arrow bar',
  ),
  near: list('arrive* reach* get* come* go*'),
  mouse: list('top touch*'),
  seconds: list('pass* wait* begin* start* go* gone later since game time timer scene ago elapse* long over'),
  minutes: list('pass* wait* begin* start* go* gone later since game time timer scene ago elapse* long over'),
  leave: list(
    'screen* scene picture* window* edge* view map world telly tv go goes going went fall* fell run* move* walk* fly* flys flies bottom top side left right',
  ),
  still: list('move* moving walk* run* stay* go going'),
  begin: list('game scene level'),
  none: list('left all every each remain* run* got have of'),
  more: list('than then'),
  less: list('than then'),
  lose: list('whole hole game player over end* finish* stop*'),
  win: list('whole hole game player end* finish* stop*'),
  again: list('start* begin* beginning game scene level all everything whole over from new zero'),
  place: list('number'),
  next: list('scene level go goes game'),
  zero: list('back go goes start* again'),
  home: list('place* position go goes went back return* again was'),
  play: list('sound* noise*'),
  music: list('play* sound* background'),
  end: list('play* playing turn* switch* put'),
  write: list('screen word* text sentence message on'),
  hide: list('go goes button'),
  show: list('button come* back out screen again'),
  remove: list('screen game go goes forever'),
  create: list('come* screen scene appear*'),
  spin: list('go goes'),
  bigger: list('size'),
  smaller: list('size'),
  faster: list('go goes move* run*'),
  slower: list('go goes move* run*'),
  follow: list('go goes run* try* tries'),
  flee: list('run* go goes away'),
  take: list('from'),
}
const fitsAny = (words: readonly string[] | undefined, word: string) =>
  words?.some((each) => (each.endsWith('*') ? word.startsWith(each.slice(0, -1)) : word === each)) ?? false

const isLike = (a: string, b: string): boolean => a === b || slip(a, b) !== null
const isSound = (word: string, stem: string, isStem: boolean) =>
  isStem ? soundOf(word).startsWith(soundOf(stem)) : soundOf(word) === soundOf(stem)
const pointsTo = (word: string, idea: Idea): 0 | 1 | 2 => {
  let found: 0 | 1 = 0
  for (const each of IDEAS[idea]) {
    const [stem, isStem] = each.endsWith('*') ? [each.slice(0, -1), true] : [each, false]
    if (word === stem || (isStem && word.startsWith(stem))) return 2
    if (isLike(word, stem) || (stem.length > 3 && isSound(word, stem, isStem))) found = 1
  }
  return found
}

const isIdea = (word: string) => (Object.keys(IDEAS) as Idea[]).some((idea) => pointsTo(word, idea) === 2)
/** A word that is right as it stands is not another one misspelt. */
const points = (word: string, idea: Idea): 0 | 1 | 2 => {
  const found = pointsTo(word, idea)
  return found === 1 && (isIdea(word) || SMALL_WORDS.has(word) || NUMBERS.includes(word)) ? 0 : found
}

export interface Gist {
  /** As the search can read it. */
  say: string
  weight: number
  /** Every word is accounted for. */
  isWhole: boolean
}
interface Word {
  text: string
  /** The Thing or the Value it names. */
  thing?: string
  value?: string
}
/** The sentence in words, where a name of two words is one: "Moon Moth". */
function wordsOf(typed: string, known: Learnt): Word[] {
  const text = typed
    .toLowerCase()
    .replaceAll('’', "'")
    // A cry is no part of the wish: its "no" denies nothing.
    .replace(/^(?:oh no|uh oh|oh yeah|oh yes|yes|ok|okay|yay|hooray|haha)\b[\s,!.]*(?=\S+ \S)/, '')
    // "Goes of the screen", "turn the music of".
    .replace(/\b((?:goes|go|going|falls?|runs?|flies|jumps?) )of\b/g, '$1off')
    .replace(/\bof\s*$/, 'off')
    .replace(/\bhalf (?:an? )?minute\b/g, '30 seconds')
    .replace(/\b(?:an?|whole|full|entire) (minute|second)\b/g, '1 $1')
    // "Over to the right a little" is about the way, not about the size.
    .replace(/\ba (?:little|tiny|wee)(?: bit)?\s*$/, 'a bit')
    .replace(/\b(?:nobody|no one|noone|(?:you |we |i )?(?:can't|cannot|cant)) (?:can )?sees?\b/g, 'hide')
    .replace(/\bnot (?:be |to be )?(?:seen|visible|shown)\b|\bbe not seen\b/g, 'hide')
    .replace(/\b(?:been|is|was|gets?|got) (?:beaten|defeated|killed)\b/g, 'lost')
    .replace(/\b(?:to|into|in|at) the (?:sky|air|ceiling)\b/g, 'up')
    .replace(/\bto the (?:floor|ground)\b/g, 'down')
  const things = [...known.pictures, ...known.texts, ...known.buttons].flatMap((name) => {
    const thing = known.thing(name)
    return [name, thing ? pluralOf(thing) : `${name}s`].map((said) => ({
      said: said.toLowerCase(),
      thing: name,
    }))
  })
  const names: { said: string; thing?: string; value?: string }[] = [
    ...things,
    ...known.values.map((name) => ({ said: name.toLowerCase(), value: name })),
  ]
  const long = names.filter(({ said }) => /\W/.test(said)).sort((a, b) => b.said.length - a.said.length)
  const pattern = new RegExp(
    [...long.map(({ said }) => said.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')), "[\\p{L}\\d']+"].join('|'),
    'gu',
  )
  const isPressing = /\b(?:button|press|push|click|clic|clik|tap|hit|hide|show)/.test(text)
  const out = (text.match(pattern) ?? []).map((found): Word => {
    const word = SMALL[found] ?? found.replace(/'s$/, '')
    // "Crabby" and "doggie" are pet names.
    const pet = /^(.+?)(?:(.)\2)?(?:y|ie)$/.exec(word)
    const pets = pet ? [`${pet[1]}${pet[2] ?? ''}`, word.replace(/(?:y|ie)$/, '')] : []
    const exact =
      names.find(({ said }) => said === found || said === word) ??
      (isIdea(word) || SMALL_WORDS.has(word) ? undefined : names.find(({ said }) => pets.includes(said)))
    // "Level 1 starts" and "from the start" are not about the button Start.
    const isVerb =
      exact?.thing !== undefined && known.buttons.includes(exact.thing) && isIdea(word) && !isPressing
    if (exact && !isVerb) return { ...exact, text: word }
    if (/^(?:player|hero|me)$/.test(word) && known.player) return { text: word, thing: known.player.name }
    const value = known.value(
      word.replace(/^(?:lifes|life|live|hearts?)$/, 'lives').replace(/^points?$/, 'score'),
    )
    if (value && known.values.includes(value) && /^(?:lifes?|lives?|hearts?|points?|scores?)$/.test(word))
      return { text: word, value }
    if (word.length < 4 || isIdea(word) || SMALL_WORDS.has(word)) return { text: word }
    const near = names.find(({ said }) => isLike(word, said))
    return near ? { ...near, text: word } : { text: word }
  })
  // "round and round" is once round.
  return out.filter(
    ({ text: word }, n) =>
      !(word === 'and' && out[n - 1]?.text === out[n + 1]?.text) &&
      !(out[n - 1]?.text === 'and' && out[n - 2]?.text === word),
  )
}
const directionOf = (word: string) => /^(up|down|left|right)(?:wards?)?$/.exec(word)?.[1]

/** What may have been meant, as sentences that the search can read. The likeliest first. */
export function gistOf(typed: string, known: Learnt): Gist[] {
  const [, before = typed, quote] = /^(.*?)["“](.{2,}?)["”]\W*$/.exec(typed) ?? []
  const words = wordsOf(before, known)
  const named = [...new Set(words.flatMap(({ thing }) => thing ?? []))]
  const isMe = (name: string) => words.some(({ text, thing }) => thing === name && text === 'me')
  const pictures = named.filter((name) => known.pictures.includes(name))
  // "Me" is whom it happens to, if another one is there.
  const value = words.find((word) => word.value)?.value
  const others = pictures.filter((name) => !isMe(name))
  // Beside a Value the player is who has it.
  const [a, b] = value
    ? words.flatMap(({ text, thing }) => (thing && text !== 'player' && others.includes(thing) ? thing : []))
    : [...others, ...pictures.filter(isMe)]
  const button = named.find((name) => known.buttons.includes(name) || known.texts.includes(name))
  const isFree = ({ thing, value }: Word) => !thing && !value
  const isOrder = (word: string) =>
    placeOf(word) !== null && words.some(({ text }) => /^(?:scene|level)$/.test(text))
  const has = (idea: Idea): number =>
    words.reduce(
      (most, word) =>
        isFree(word) && !(idea === 'seconds' && isOrder(word.text))
          ? Math.max(most, points(word.text, idea))
          : most,
      0,
    )
  const numberOf = (word: string) =>
    /^\d+$/.test(word) ? word : NUMBERS.includes(word) ? String(NUMBERS.indexOf(word)) : TENS[word]
  const numbers = words.flatMap(({ text }) => numberOf(text) ?? (isOrder(text) ? String(placeOf(text)) : []))
  const number = numbers.at(-1)
  const counts = words.some(({ text }) => /^(?:one|1)$/.test(text)) ? 1 : 0
  const isNot = has('not') === 2
  const out: Gist[] = []
  /** `ideas`: what it needs, and "?" before what it only allows. `also`: words that it accounts for besides. */
  const add = (
    say: string | false | undefined | null,
    weight: number,
    ideas: readonly (Idea | `?${Idea}`)[] = [],
    also: readonly string[] = [],
  ) => {
    if (!say) return
    const bare = ideas.map((each) => each.replace('?', '') as Idea)
    const needed = ideas.flatMap((each) => (each.startsWith('?') ? [] : [has(each as Idea)]))
    if (needed.some((each) => each === 0)) return
    const text = ` ${say.toLowerCase()} `
    const isOf = (name: string) => text.includes(` ${name.toLowerCase()} `)
    const left = words.filter((word) => {
      // "The player has lost" is about the game, and "the player's points" about the Value.
      if (word.thing)
        return !isOf(word.thing) && !(/^(?:player|me)$/.test(word.text) && !known.pictures.some(isOf))
      if (word.value) return !isOf(word.value)
      if (bare.some((idea) => points(word.text, idea) > 0 || fitsAny(BESIDE[idea], word.text))) return false
      if (fitsAny(also, word.text)) return false
      if (/^(?:not|no|never|\w+n't|nobody|nothing|without)$/.test(word.text)) return true
      const own = numberOf(word.text) ?? (isOrder(word.text) ? String(placeOf(word.text)) : undefined)
      if (own !== undefined) return own === '1' ? false : !isOf(own)
      return !SMALL_WORDS.has(word.text)
    })
    out.push({
      say,
      weight: weight + needed.reduce((sum, each) => sum + each, 0),
      // Two numbers, of which one would get lost, were both meant.
      isWhole: left.length === 0,
    })
  }
  const free = words.filter(isFree).map(({ text }) => text)
  const about = () => {
    for (const { text, value: name } of words)
      for (const how of free) {
        const word = /^clos/.test(how) ? 'closed' : /^open/.test(how) ? 'open' : how
        const own = name ? name.toLowerCase().split(' ')[0] : text
        const found = own && own !== word && known.statement(own, word, isNot)
        if (found) return { say: found, words: [text, how] }
      }
    return undefined
  }
  const state = about()
  const direction = free.map(directionOf).find(Boolean)
  const onlyButton = known.buttons.length === 1 && free.includes('button') ? known.buttons[0] : undefined
  const pressed = button && known.buttons.includes(button) ? button : button ? undefined : onlyButton

  if (known.side === 'when') {
    if (state) add(state.say, 6, ['?not'], state.words)
    const every = has('every') === 2
    if (number && has('seconds'))
      add(`${every ? 'every' : 'after'} ${number} seconds`, 7, ['seconds', every ? 'every' : '?begin'])
    if (number && has('minutes'))
      add(
        `${every ? 'every' : 'after'} ${Number(number) * 60} seconds`,
        7,
        ['minutes', every ? 'every' : '?begin'],
        [number],
      )
    if (value && number) {
      const than =
        free.includes('than') ||
        free.includes('past') ||
        free.includes('beyond') ||
        free.includes('then') ||
        free.includes('above') ||
        free.includes('over')
      const reach = list(
        'get* reach* go goes arrive* come* until up count* hit* at least same equal* remain* left have got now',
      )
      // "Only one life remains", "a hundred on the nose"
      const isOnly = free.some((word) => /^(?:only|just|exact\w*|nose|remain\w*|precise\w*)$/.test(word))
      if (isOnly && !than && !has('less') && !free.includes('least'))
        add(`${value} is ${number}`, 5, [], [...reach, 'only', 'just', 'exact*', 'precise*', 'on', 'nose'])
      else if (than && has('more')) add(`${value} is above ${number}`, 5, ['more'], reach)
      else if (has('less')) add(`${value} is below ${number}`, 5, ['less'], reach)
      else add(`${value} is ${number === '0' ? '0' : `at least ${number}`}`, 5, ['?more'], reach)
    } else if (value) {
      add(`${value} is 0`, 3, ['none', '?not', '?zero'])
      // "It does not remain any life"
      if (free.some((word) => /^(?:left|remain\w*|any|more|anymore)$/.test(word)))
        add(`${value} is 0`, 3, ['not'], ['left', 'remain*'])
    }
    // "My number is 5": which one, nobody knows.
    if (!value && !a && number && !has('seconds') && !has('minutes') && !has('place'))
      for (const name of known.values) add(`${name} is ${number}`, 0, [], ['numb*', 'count*'])
    for (const key of ['space', 'enter', 'up', 'down', 'left', 'right']) {
      const own = free.filter((word) => isLike(word, key))
      if (own.length === 0 || (a && key !== 'space')) continue
      const isKeyed = free.some((word) => /^(?:key|arr?ow|bar|keyboard)$/.test(word))
      // "Right when we get into the scene"
      if (!isKeyed && !has('press') && words.length > 3) continue
      add(
        `${key} is pressed`,
        isKeyed ? 6 : 2,
        [has('press') ? 'press' : '?press'],
        [...own, 'key', 'arow', 'arrow', 'bar', 'keyboard'],
      )
    }
    if (pressed && !isNot) add(`the button ${pressed} is pressed`, has('press') ? 7 : 1, ['?press', '?mouse'])
    if (a && !b) {
      // "The mouse clicks over the apple" is a click.
      if (!has('press')) add(`the pointer is over ${a}`, 3, ['mouse', 'over'], ['go', 'goes', 'top'])
      add(`the pointer presses ${a}`, 3, ['press', '?mouse'])
      add(`the pointer presses ${a}`, 3, ['mouse'])
      const isPlace = free.some((word) =>
        /^(?:screen|picture|edge|telly|tv|window|view|world|map)$/.test(word),
      )
      add(`${a} leaves the screen`, isPlace ? 5 : 3, ['leave'])
      add(`${a} is not moving`, isNot ? 1 : 3, ['still'])
      if (isNot) add(`${a} is not moving`, 4, ['move', 'not'], ['anymore', 'more', 'no'])
      const all =
        has('none') === 2 &&
        free.some((word) => !isPlace && /^(?:all|no|none|not|every|more|anymore|left)$/.test(word))
      if (!value) add(`there is no ${a} left`, all ? 4 : 1, ['none', '?not'])
      // "It does not stay any apple" and "the star isn't wizzing no more": how many, and what it does.
      const isDoing = free.some((word) => /ing$/.test(word))
      const isAny = free.some((word) => /^(?:any|more|anymore|left|remain\w*|exist\w*)$/.test(word))
      if (has('still') && isDoing) add(`${a} is not moving`, 6)
      if (isNot && isDoing) add(`${a} is not moving`, 8)
      else if (isNot && isAny && !has('move'))
        add(`there is no ${a} left`, 6, ['not'], ['stay*', 'remain*', 'left'])
    }
    if (a && b) {
      if (isNot) add(`${a} is not touching ${b}`, 3, ['not'], list('touch* hit* on'))
      else {
        add(`${a} is near ${b}`, 4, ['near'], list('get* come* go* very'))
        // Between two of them there is little else that can happen.
        add(
          `${a} touches ${b}`,
          3,
          [],
          list(
            'touch* hit* bump* meet* eat* ate catch* caught crash* collid* reach* find* found and take* together each other bonk* boink* whack* smack* smash* slam* bash* boop* grab* got gotten contact* run* walk* go goes against',
          ),
        )
      }
    }
    if (!a && !value && !button) {
      if (number === undefined || known.scene.endsWith(` ${number}`)) {
        add('the scene starts', 3, ['begin', 'place'])
        add('the scene starts', 1, ['begin'])
        if (number) add('the scene starts', 3, ['move', 'place'])
        if (
          /\b(?:get|gets|come|comes|arrive|arrives|enter|enters) (?:in|into|to|on) (?:this|the) (?:scene|level|game)\b/.test(
            typed.toLowerCase(),
          )
        )
          add('the scene starts', 4)
      }
      // "The key of letter A"
      const low = typed.toLowerCase()
      const letter =
        /\b(?:key|letter)\b.*\b([b-z]|a(?=\s*(?:key|button)?$))\b/.exec(low)?.[1] ??
        /\b([b-z]) (?:key|button|letter)\b/.exec(low)?.[1]
      if (letter) add(`${letter} is pressed`, 8, ['?press'], [letter, 'key', 'letter'])
      add('the pointer is pressed', 2, ['press', '?mouse'], list('screen anywhere somewhere'))
    }
  } else if (!isNot || (has('end') && has('music'))) {
    const noValue = value ? -2 : 3
    add('lose the game', noValue, ['lose'])
    add('win the game', noValue, ['win'])
    if (!a && has('place') && number && number !== '0')
      add(
        `go to scene ${number}`,
        6,
        ['place'],
        list('go goes move* start* open* now enter* jump* play change*'),
      )
    if (!a) add('go to the next scene', has('place') ? 3 : 1, ['next', '?place'])
    if (!a && !value && (!number || number === '0')) {
      const isAll = free.some((word) => /^(?:game|all|whole)$/.test(word) || isLike(word, 'everything'))
      const [one, two] = ['restart the game', 'restart this scene']
      add(isAll ? one : two, 3, ['again'], ['do', 'play'])
      add(isAll ? two : one, 1, ['again'])
      if (
        free.includes('game') &&
        has('begin') &&
        free.some((word) => /^(?:new|scratch|whole|zero|over)$/.test(word))
      )
        add(one, 4, ['begin'], ['game', 'whole', 'new', 'scratch', 'zero', 'over', 'all'])
      // "Game finished" does not say who has won.
      if (free.includes('game') && has('end')) {
        add('lose the game', 2, ['end'])
        add('win the game', 1, ['end'])
      }
    }
    if (!a) {
      add('stop the music', 4, ['music', 'end'])
      if (!has('end')) add('play the music', 3, ['music', '?begin'])
    }
    const sound = free.find((word) => word.length > 2 && known.sound(word) && !known.thing(word))
    // "Pop out one more apple" is no sound.
    if (sound)
      add(`play sound ${sound}`, a && !has('play') ? 1 : 4, [has('play') ? 'play' : '?play'], [sound])
    if (quote) add(`write ${quote}`, 5, [has('write') ? 'write' : '?write', '?show'])
    if (state) add(`mark that ${state.say}`, 6, [], state.words)
    if (value) {
      const by = number && number !== '0' ? number : '1'
      if (number && has('home') && !counts)
        add(`set ${value} to ${number}`, 5, ['home', '?zero'], ['set', 'make'])
      if (has('zero') || number === '0')
        add(`set ${value} to 0`, 5, ['?zero', '?home'], ['set', 'make', 'all'])
      add(`take ${by} from ${value}`, 3, ['take'])
      add(`add ${by} to ${value}`, 2, [has('add') ? 'add' : '?add'])
      // Which way nobody can tell: both.
      if (!has('add') && !has('take')) add(`take ${by} from ${value}`, 1)
    }
    const words_ = button ?? onlyButton
    if (words_) {
      add(`hide ${words_}`, 3, ['hide'], ['button'])
      add(`show ${words_}`, 3, ['show'], ['button'])
    }
    if (a && b) {
      add(`${a} follows ${b}`, 4, ['follow'])
      add(`${a} runs away from ${b}`, 5, ['flee'])
      add(`launch ${a} towards ${b}`, 4, ['shoot'], ['towards', 'toward'])
      add(`move ${a} to ${b}`, 3, [], list('go goes move* jump* where place bring* teleport*'))
    }
    if (a) {
      const own = (name: string) => {
        const stem = name.toLowerCase().replace(/(?:ing|y|ed|s)$/, '')
        return stem.length > 2
          ? free.filter((word) => word.startsWith(stem.slice(0, Math.max(4, stem.length - 1))))
          : []
      }
      const isNap = free.some((word) => /^(?:night\w*|nap\w*|snooz\w*|doz\w+|asleep|bed|zz+)$/.test(word))
      const look = known
        .thing(a)
        ?.looks.find(({ name }) => own(name).length > 0 || (isNap && /^(?:a?sleep|nap)/i.test(name)))
      if (look)
        add(
          `make ${a} ${look.name}`,
          5,
          [],
          [
            ...own(look.name),
            'picture',
            'look',
            'change',
            'show',
            'asleep',
            'night*',
            'nap*',
            'snooz*',
            'doz*',
            'bed',
            'go',
            'goes',
          ],
        )
      const alone = b ? 1 : 2
      if (direction) {
        const way = [`${direction}*`, 'over', 'step*']
        add(`launch ${a} ${direction}`, 4, ['shoot'], way)
        add(`move ${a} ${direction}`, 3, ['?move'], way)
      }
      add(`hide ${a}`, alone, ['hide'])
      // "Show the hidden apple" says how it was.
      add(`show ${a}`, has('hide') ? alone + 2 : alone, ['show'], ['hid*'])
      add(`send ${a} back to the start`, has('home') === 2 ? alone : 1, ['home'])
      // "Fling it to the left really fast" is about where it goes.
      for (const how of ['bigger', 'smaller', 'faster', 'slower'] as const)
        if (!direction || !(has('shoot') || has('move'))) add(`make ${a} ${how}`, alone + 1, [how])
      add(`make ${a} spin`, alone + 1, ['spin'])
      add(`make ${a} jump`, alone + 1, ['jump'])
      add(`stop ${a}`, alone, ['still'])
      add(`remove ${a}`, alone, ['remove'])
      const other = known.player?.name
      if (!b && other && other !== a) add(`${a} runs away from ${other}`, 5, ['flee'])
      const isAway = free.includes('away') && free.some((word) => /^(?:run|ran|fly|flies)/.test(word))
      if (!b && other && other !== a && isAway)
        add(`${a} runs away from ${other}`, 5, [], ['run*', 'ran', 'fly', 'flies', 'away'])
      const isNew = free.some((word) =>
        /^(?:new|another|nuther|anuther|many|lots|extra|come|comes|more)$/.test(word),
      )
      add(`create ${a} somewhere in the scene`, isNew ? 3 : 1, ['create'])
    }
  }
  const seen = new Set<string>()
  return out.sort((x, y) => y.weight - x.weight).filter(({ say }) => !seen.has(say) && seen.add(say))
}
/** The one meaning that accounts for every word, if there is one and no other does it as well. */
export function understood(typed: string, known: Learnt): string | null {
  const all = gistOf(typed, known)
  const whole = all.filter(({ isWhole }) => isWhole)
  const [best, second] = whole
  if (!best || best.weight < (all[0]?.weight ?? 0)) return null
  return second && second.weight === best.weight ? null : best.say
}
/** The words that nothing accounts for: neither a name, nor a number, nor any idea. */
export const unknownWords = (typed: string, known: Learnt): string[] =>
  wordsOf(typed.replace(/["“].*/, ''), known).flatMap(({ text, thing, value }) => {
    if (
      thing ||
      value ||
      SMALL_WORDS.has(text) ||
      /^\d/.test(text) ||
      NUMBERS.includes(text) ||
      directionOf(text)
    )
      return []
    const isBeside = Object.values(BESIDE).some((words) => fitsAny(words, text))
    const isHeard = (Object.keys(IDEAS) as Idea[]).some((idea) => points(text, idea) > 0)
    return isBeside || isHeard || known.sound(text) ? [] : [text]
  })
