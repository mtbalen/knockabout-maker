// Other ways to say what the catalogue says: "crab gets star" for "Crab touches Star", "score > 10" for "Score is above
// 10". Each gives the catalogue's own words, or a step, which the search then reads as if they had been typed. What no
// rule can do gets an answer of its own.
import {
  type Param,
  type Params,
  type SettingData,
  type Thing,
  type ThingId,
  type ThingRef,
  TRAITS,
  type TraitType,
} from '@knockabout/model'
import { pluralOf } from '../shell/ui/count.ts'
import type { Side } from './phrases.ts'
import { placeOf } from './spelling.ts'

/** What the project must have before a step can work. It is made with the step, and the row says so. */
export type Need =
  | { kind: 'trait'; thing: ThingId; type: TraitType; settings?: Record<string, SettingData> }
  /** A Thing of words, on the screen, called NEW_THING until it is made. */
  | { kind: 'words' }
/** A step with some gaps filled, and what goes with it. */
export interface Say {
  word: string
  with: Params
  not?: boolean
  /** Beside the words of the row: what else choosing it does. */
  hint?: string
  /** The rule runs only when it becomes true. */
  once?: boolean
  /** Straight after it, on the same side. */
  more?: { word: string; with: Params }[]
  need?: Need
  /** The rest goes in a rule below, for when this timer finishes. */
  timer?: string
}
/** Nothing for a rule to do: a trait does it. Choosing it leads to the trait's settings. */
export interface Already {
  already: TraitType
  thing: Thing
  /** What follows the name: "walks with the arrow keys already". */
  words: string
}
/** Words of the catalogue to read instead, or a step. */
export type Meant = string | Say | Already
/** The id of a Thing of words that is made with the phrase. */
export const NEW_THING = 't_new'

/** What the project has, asked by what someone typed. */
export interface Known {
  side: Side
  isFlat: boolean
  /** The catalogue's own words found something already. */
  isPlain?: boolean
  /** We have put a name before the words, so they are no name for a Value: "Crab jump". */
  isGuess?: boolean
  thing(name: string): Thing | undefined
  /** Its name, for "points", "life" or half a name. */
  value(name: string): string | undefined
  /** The Value itself, for sums. */
  valueId(name: string): string | undefined
  control(name: string): string | undefined
  /** Whoever a step is most likely about when nobody is named. */
  main: ThingRef | null
  /** Who the player moves, or else `main`. */
  player: Thing | undefined
  /** What "it" most likely is: the last one the rule speaks of that is not the player. */
  it: Thing | undefined
  /** The one that would go after this one. */
  hunter(target: Thing): Thing | undefined
  /** A Thing made of words that shows no Value, so that nothing is written over. */
  text: ThingRef | null
  /** A sound of the project by its name. */
  sound(name: string): string | undefined
  /** Its music by name. Without a name, the only one there is. */
  music(name: string): string | undefined
  /** What a Value starts with, by the Value's name. */
  start(name: string): number | undefined
  /** "Door is not open", if the game has such a Value: for "door", "closed". */
  statement(about: string, state: string, isNot?: boolean): string | undefined
  /** A Look of this Thing by its name. */
  look(thing: Thing, name: string): string | undefined
  /** The name of the scene that the rule is in. */
  scene: string
  /** Has any Look more than one picture? */
  isAnimated: boolean
  /** Has any Thing more than one Look? */
  hasLooks: boolean
  /** Does a rule zoom in, so that there is a way out? */
  isZoomed: boolean
  /** Does any rule take this Thing out of the game? */
  isRemoved(thing: Thing): boolean
  /** Somebody whom the player moves with the controls. */
  played: Thing | undefined
  /** "the arrow keys", or whatever this player moves with. */
  arrows(player: unknown): string
  /** Somebody in this game walks and jumps. */
  isSideOn: boolean
  /** The rule is about two that touch, so that what happens is a push, and no way of getting about. */
  isTouch: boolean
  /** One that belongs anywhere in the scene, such as what was just picked up. Not what is shot. */
  isLoose(thing: Thing): boolean
  /** Who else the rule speaks of. */
  beside(thing: Thing): ThingRef | undefined
  /** A name for a timer that no rule uses. */
  timer: string
}

const KEYS: Readonly<Record<string, string>> = {
  ArrowLeft: 'left arrow',
  ArrowRight: 'right arrow',
  ArrowUp: 'up arrow',
  ArrowDown: 'down arrow',
  ShiftLeft: 'Shift',
  ShiftRight: 'Shift',
  ControlLeft: 'Ctrl',
  ControlRight: 'Ctrl',
  Escape: 'Esc',
}
/** What is printed on a key: "Space", "left arrow", "A". */
export const keyWords = (code: string): string => KEYS[code] ?? code.replace(/^(Key|Digit)/, '')
/** "Space or Z" */
export const keysOf = (codes: readonly string[]): string =>
  [...new Set(codes.map(keyWords))].slice(0, 2).join(' or ')
const OTHER_NAMES: Readonly<Record<string, string>> = {
  spacebar: 'space',
  'space bar': 'space',
  escape: 'esc',
  control: 'ctrl',
  return: 'enter',
}
/** The name of a key without "key" or "arrow", so that "press left" and "left arrow key" are the same. */
export const bareKey = (typed: string): string => {
  const name = typed
    .toLowerCase()
    .replace(/^the /, '')
    .replace(/^arrow (left|right|up|down)$/, '$1')
  const short = name.replace(/(?: (?:key|button|arrow))+$/, '')
  return OTHER_NAMES[short] ?? short
}
const isKey = (name: string) =>
  /^(?:[a-z0-9]|enter|space|shift|tab|ctrl|alt|esc|backspace|delete|f\d+|left|right|up|down)$/.test(name)

const ONE = /^(?:a|an|one|another|1)?$/
const amount = (typed: string | undefined): string => (!typed || ONE.test(typed) ? '1' : typed)
const TOWARDS: Readonly<Record<string, [number, number]>> = {
  right: [1, 0],
  left: [-1, 0],
  up: [0, -1],
  down: [0, 1],
}
const EDGE: Readonly<Record<string, string>> = {
  left: ' on the left',
  right: ' on the right',
  top: ' at the top',
  bottom: ' at the bottom',
}
const capital = (text: string) => text.replace(/^\p{Ll}/u, (letter) => letter.toUpperCase())

type Found = (string | undefined)[]
type Way = [RegExp, (found: Found, known: Known) => Meant[] | null]

const SOMEBODY = '(?:(?:i|you|we|they|someone|somebody|the player|player)(?: am| is| are)? )?'
const MOUSE = '(?:the |a |my )?(?:left )?(?:mouse|pointer|cursor|finger|touch ?screen)(?: button| key)?'
/** The mouse, wherever it is: nobody is clicked. */
const POINTER: readonly Way[] = [
  [
    new RegExp(
      `^${SOMEBODY}(?:stop(?:s|ped)? (?:click|press|hold|touch)ing|lets? go(?: of)?|releases?|lifts?)(?: up)? ${MOUSE}$|^${SOMEBODY}stops? (?:clicking|tapping)$|^${MOUSE} (?:is |goes |comes |gets )?(?:up|let go|released|lifted)$`,
    ),
    () => ['the pointer is let go'],
  ],
  [
    new RegExp(
      `^${SOMEBODY}(?:holds?|holding|keeps? (?:hold|press|click)ing)(?: down)? (?:down )?${MOUSE}(?: down)?$|^${MOUSE} (?:is )?(?:being )?(?:held|held down|holding|is down|stays down)$`,
    ),
    () => ['the pointer is held down'],
  ],
  [
    new RegExp(
      `^${SOMEBODY}(?:clicks?|taps?|clicked|tapped|clicking|tapping)(?: (?:on|with))?(?: (?:${MOUSE}|(?:the )?screen|anywhere|somewhere|anything|once))*$|^(?:the )?screen (?:is |gets )?(?:touched|tapped|clicked|pressed)$|^${SOMEBODY}(?:press(?:es)?|push(?:es)?|hits?|touch(?:es)?) (?:on )?(?:${MOUSE}|(?:the )?screen)$|^${MOUSE} (?:is |gets |goes )?(?:clicks?|clicked|clicking|taps?|tapped|down|pressed|pushed)(?: down)?$`,
    ),
    () => ['the pointer is pressed'],
  ],
  [
    new RegExp(`^${MOUSE} (?:is )?(?:over|on) (?:nothing|nobody|no one)$`),
    () => [{ word: 'pointer.isOverNone', with: {} }],
  ],
  [
    new RegExp(
      `^no (.+?) (?:is )?(?:under|below|beneath|at) ${MOUSE}$|^${MOUSE} (?:is )?(?:not over|off) (?:any |the |a )?(.+)$`,
    ),
    ([, a, b], { thing }) => {
      const who = thing(a ?? b ?? '')
      return who ? [{ word: 'pointer.isOverNone', with: { who: { ref: who.id } } }] : null
    },
  ],
  [
    new RegExp(`^(.+?) (?:is )?(?:under|below|beneath) ${MOUSE}$`),
    ([, a = ''], { thing }) => (thing(a) ? [`the pointer is over ${a}`] : null),
  ],
]
/** Seconds of "3 secs", "2 mins". */
const UNIT = '(seconds?|secs?|s|minutes?|mins?)'
const inSeconds = (n = '1', unit = 's') => (/half/i.test(n) ? 0.5 : Number(n)) * (/^m/i.test(unit) ? 60 : 1)

const WHEN: readonly Way[] = [
  ...POINTER,
  [
    /^(?:there is |i have |we have |i've got )?no (?:more )?time(?: is)?(?: left| any ?more)?$/,
    (_, { value }) => (value('time') ? null : [{ word: 'timer.finishes', with: {} }]),
  ],
  [
    /^(?:all day(?: long)?|the whole time|all along|non ?-?stop|constantly|continuously|every (?:step|frame|moment|tick))$/,
    () => ['always'],
  ],
  [
    new RegExp(`^(?:once |one time )?(?:every|each|per)(?: (\\d+(?:\\.\\d+)?|half(?: an?)?))? ?${UNIT}$`),
    ([, n, unit]) => [`every ${inSeconds(n, unit)} seconds`],
  ],
  [
    /^(.+?) (?:drops?|falls?|goes|go|gets?|sinks?|rises?|climbs?|is|are)(?: (?:down|up))?(?: to)? (below|under|above|over) (-?\d+(?:\.\d+)?)$/,
    ([, name = '', way = '', n], known) =>
      known.value(name) ? compared(known, name, /below|under/.test(way) ? 'below' : 'above', n) : null,
  ],
  // "The timer Clock runs out"
  [
    /^(?:the |my )?(?:timer|clock|countdown)(?: (?:called|named))? (.+?) (?:(?:has |have |is )?(?:runs? out|ran out|run out|ends?|ended|stops|stopped|finished|finishes|expired|expires)|(?:is|gets?|goes|has) (?:up|over|done|off)|(?:reaches|is|hits|gets to|gets down to|goes to) (?:0|zero)|rings)$/,
    ([, name = '']) =>
      /^(?:is|has|have)$/i.test(name) ? null : [{ word: 'timer.finishes', with: { name: capital(name) } }],
  ],
  [
    /^(once|twice|(\d+) times) (?:a|an|per|every|each) (second|minute)$/,
    ([, how = '', n, unit]) => {
      const seconds = (unit === 'minute' ? 60 : 1) / (n ? Number(n) : how === 'twice' ? 2 : 1)
      return Number.isFinite(seconds) ? [`every ${Math.round(seconds * 100) / 100} seconds`] : null
    },
  ],
  [
    /^(?:(?:i|you|we) (?:have |get |got ))?(more than|over|above|less than|fewer than|under|below|at least|at most) (-?\d+(?:\.\d+)?) (\D+)$/,
    ([, how = '', n, name = ''], known) =>
      compared(known, name, /^at/.test(how) ? how : /more|over|above/.test(how) ? 'above' : 'below', n),
  ],
  [
    /^(?:the |my )?(?:timer|clock|countdown)(?: (?!is )(.+?))? (?:is )?(?:still )?(?:going|running|ticking|on|counting(?: down)?)$/,
    ([, name]) => [{ word: 'timer.isRunning', with: name ? { name: capital(name) } : {} }],
  ],
  [
    /^(.+?)(?:'s)? (?:own )?(?:timer|clock|countdown) (?:runs? out|ends?|is up|is over|is done|is finished|stops|goes off|rings)$/,
    ([, who = ''], { thing }) => {
      const found = thing(who)
      return found ? [{ word: 'copy.timerFinishes', with: { who: { ref: found.id } } }] : null
    },
  ],
  [
    /^(?:the |all )?(?:speech|talk|talking|dialogue|conversation|speaking|chat) (?:ends?|is over|is done|is finished|finishes|finished|stops|closes)$|^(?:everyone|everybody|nobody|he|she|they|someone) (?:stops?|finish(?:es)?|is done|has finished) (?:talking|speaking)$/,
    () => ['the talking finishes'],
  ],
  [
    /^(?:the )?(?:answer|reply|choice)(?: to (.+?))? is (?:number |choice )?(\d)$/,
    ([, name, n]) => [
      { word: 'speech.answered', with: { ...(name ? { name: capital(name) } : {}), choice: Number(n) } },
    ],
  ],
  [
    /^(.+?) (?:can see|sees?|spots?|notices?|looks? at|is looking at|faces) (?:the |a |an )?(.+)$/,
    ([, a = '', b = ''], { thing }) => (thing(a) && thing(b) ? [`${a} is facing ${b}`] : null),
  ],
  [
    /^(?:pick |choose |find |take |get )(?:the )?(?:closest|nearest) (.+?) (?:to|of) (?:the )?(.+)$/,
    ([, a = '', b = ''], { thing }) => (thing(a) && thing(b) ? [`choose the nearest ${a} to ${b}`] : null),
  ],
  [
    /^(.+?) (?:has|have|got) (?:the |its |a )?(.+?) (?:turned on|switched on|on)$/,
    ([, who = '', name = ''], { thing }) => {
      const found = thing(who)
      const own = found?.traits.find(({ type }) => TRAITS[type].name.toLowerCase() === name.toLowerCase())
      return own && found ? [{ word: 'trait.isOn', with: { trait: own.type, who: { ref: found.id } } }] : null
    },
  ],
  [
    /^(?:the )?(.+?) (?:is|are|gets?|becomes?) (\p{L}+)$/u,
    ([, about = '', state = ''], { statement }) => {
      const found = statement(about, state)
      return found ? [found] : null
    },
  ],
  // "10 or more"
  [
    /^(?:(?:i|you|we) (?:have |get |got ))?(?:(.+?) (?:is |are |gets? (?:to )?|reaches |hits )?)?(-?\d+(?:\.\d+)?) or (more|higher|over|above|greater|bigger|better|less|fewer|lower|under|below|smaller)(?: (.+))?$/,
    ([, a, n, way = '', b], known) =>
      compared(
        known,
        a ?? b ?? '',
        /less|fewer|lower|under|below|smaller/.test(way) ? 'at most' : 'at least',
        n,
      ),
  ],
  [
    /^(.+?) (?:is |are )?(greater|more|bigger|higher|less|fewer|lower|smaller) than or (?:equal|the same)(?: to| as)? (-?\d+(?:\.\d+)?)$/,
    ([, name = '', way = '', n], known) =>
      compared(known, name, /less|fewer|lower|smaller/.test(way) ? 'at most' : 'at least', n),
  ],
  [
    /^(?:nobody|no one|nothing|none|no enemies) (?:is |are )?(?:left|remains?|there)$|^(?:everyone|everybody|everything|they|all) (?:is |are )?(?:all )?(?:gone|dead|collected|removed)$/,
    (_, { player, hunter }) => [`there is no ${(player && hunter(player)?.name) ?? ''} left`],
  ],
  [
    /^(?:(?:i|you|we) (?:have |get |got |collect(?:ed)? |have collected )|collect(?:ed)? )?(\d+) (.+?)(?: (?:are |have been |is |were )?(?:collected|eaten|caught|picked up|found|gone))?$/,
    ([, n, name = ''], { thing, value }) => {
      const what = thing(name)
      if (what) return [`${pluralOf(what)} collected is at least ${n}`]
      return value(name) ? [`${value(name)} is at least ${n}`] : null
    },
  ],
  [
    /^(?:the )?(?:animation|look|picture)(?: of (.+?))? (?:is |has )?(?:finished|finishes|ends|ended|over|done|stops)$/,
    ([, who], { thing, player }) => {
      const found = who ? thing(who) : player
      return [{ word: 'look.finishes', with: found ? { who: { ref: found.id } } : {} }]
    },
  ],
  // How it ends is what a rule says. These are the usual reasons.
  [
    /^(?:(?:i|you|we|the player|player) )?(?:wins?|won|(?:have|has) won)(?: the)?(?: game)?$/,
    (_, { player, hunter, value }) => {
      const prize = player && hunter(player)
      return [
        prize ? `there is no ${prize.name} left` : 'there is no',
        ...(value('score') ? [`${value('score')} is at least 10`] : []),
      ]
    },
  ],
  [
    /^(?:(?:i|you|we|the player|player) )?(?:loses?|lost|game over|(?:is|am|are) dead|dies?|died)(?: the)?(?: game)?$/,
    (_, { value }) => [`${value('lives') ?? 'Lives'} is 0`],
  ],
  [
    /^(.+?) (?:has|have|has got|holds|carries|owns|is holding|is carrying|picked up|has picked up|found|has found|collected|has collected)(?: got)? (?:the |a |an )?(.+)$/,
    ([, who = '', what = ''], { thing, isRemoved }) => {
      const found = thing(what)
      if (!found || !thing(who) || thing(who) === found) return null
      const gone: Say = { word: 'copy.noneLeft', with: { who: { ref: found.id } } }
      return [
        isRemoved(found)
          ? gone
          : { ...gone, hint: `needs another rule: when ${who} touches ${what}, remove ${what}` },
        `${who} touches ${what}`,
      ]
    },
  ],
  [
    /^(?:click|tap|press|clicks|taps|clicked|click(?:ing)?)(?: on)? (?:the |a )?(.+)$/,
    ([, what = ''], { thing }) => (thing(what) ? [`the pointer presses ${what}`] : null),
  ],
  [
    /^(?:i|you|we|someone|the player) (?:clicks?|taps?|press(?:es)?)(?: on)? (?:the |a )?(.+)$/,
    ([, what = ''], { thing }) => (thing(what) ? [`the pointer presses ${what}`] : null),
  ],
  [
    /^(.+?) (?:is |gets? |comes? )?(?:near|nearby|near to|close to|next to|beside|by) (?:the |a |an )?(.+)$/,
    ([, a = '', b = ''], { thing }) => (thing(a) && thing(b) ? [`${a} is within 100 of ${b}`] : null),
  ],
  [
    /^(.+?) (?:lands?|jumps?|stomps?|bounces?|falls?|is|stands?)(?: down)? (?:on top of|on|onto) (?:the |a |an )?(.+)$/,
    ([all = '', a = '', b = ''], { thing }) => {
      const [who, whom] = [thing(a), thing(b)]
      if (!who || !whom) return null
      const with_ = { a: { ref: who.id }, b: { ref: whom.id } }
      if (/ (?:is|stands?) on/i.test(all)) return [{ word: 'copy.isTouching', with: with_ }]
      const falls = who.traits.some(({ type }) => type === 'platformWalker')
      return [
        {
          word: 'copy.touches',
          with: with_,
          ...(falls
            ? {
                hint: `while ${who.name} is falling`,
                more: [{ word: 'platformWalker.isFalling', with: { who: { ref: who.id } } }],
              }
            : {}),
        },
      ]
    },
  ],
  // Keys
  [
    /^(?:(?:i|you|we|the player|someone) )?(?:press|push|hit|tap|use)(?:es|s)? (.+)$/,
    ([, key = ''], { control }) => pressed(control(key), 'input.pressed'),
  ],
  [
    /^(?:(?:i|you|we|the player|someone) )?hold(?:s|ing)?(?: down)? (.+)$/,
    ([, key = ''], { control }) => pressed(control(key), 'input.held'),
  ],
  [
    /^(?:(?:i|you|we|the player|someone) )?(?:let go of|releases?) (.+)$/,
    ([, key = ''], { control }) => pressed(control(key), 'input.released'),
  ],
  [
    /^(.+?) (?:is |gets )?(pressed|pushed|hit|held|held down|down|released|let go)$/,
    ([, key = '', how = ''], { control }) =>
      pressed(
        control(key),
        /held|down/.test(how) ? 'input.held' : /rele|let/.test(how) ? 'input.released' : 'input.pressed',
      ),
  ],
  [/^(.+)$/, ([, key = ''], { control }) => pressed(control(key), 'input.pressed')],

  // Edges and the way out
  [
    /^(.+?) (?:touch(?:es)?|hits?|reaches|is at|gets? to|bumps? into|runs? into|goes to) (?:the )?(?:(left|right|top|bottom)(?: (?:edge|side|wall|border))?|(?:edge|side|border)s?)(?: of (?:the )?\w+)?$/,
    ([, who = '', side], { thing }) =>
      thing(who) ? [`${who} is at the scene's edge${EDGE[side ?? ''] ?? ''}`] : null,
  ],
  [
    /^(.+?) (?:leaves|goes off|goes out of|goes outside|falls off|walks off|flies off|gets off|exits|is off|is out of|is outside)(?: of)? ?(?:the )?(screen|view|scene|map|level|world|room)$/,
    ([, who = '', where = '']) => [
      /screen|view/.test(where) ? `${who} is not on screen` : `${who} is outside the scene`,
    ],
  ],
  [
    /^(.+?) (?:falls?|drops?)(?: (?:off|down|out|away|in|into|over)(?: .*)?)?$/,
    ([, who = ''], { thing, isFlat }) =>
      thing(who) ? [`${who} is outside the scene${isFlat ? ' at the bottom' : ''}`] : null,
  ],

  // None left
  [
    /^(?:all|every|each)(?: of)?(?: the)? (.+?)(?: (?:is|are|gets?|has been|have been|were))?(?: all)? (?:collected|gone|eaten|dead|removed|destroyed|killed|found|taken|caught|picked up|finished|popped)$/,
    ([, who = '']) => [`there is no ${who} left`],
  ],
  [
    /^(?:there (?:is|are) )?(?:no|not any|zero)(?: more)? (.+?)(?: (?:left|remaining|any ?more|remain))?$/,
    ([, who = ''], { thing, value }) =>
      thing(who) ? [`there is no ${who} left`] : [`${value(who) ?? who} is 0`],
  ],
  [/^(?:run|runs|ran) out of (.+)$/, ([, who = ''], { value }) => [`${value(who) ?? who} is 0`]],
  [
    /^(.+?) (?:dies|die|died|is dead|are dead|is gone|are gone|are all gone|is killed|gets killed|is destroyed|gets destroyed|is removed|disappears|disappear|is eaten|is collected)$/,
    ([, who = ''], { thing }) => (thing(who) ? [`there is no ${who} left`] : null),
  ],

  // Numbers
  [
    /^(.+?) (?:is |gets |goes )?(?:more than|greater than|bigger than|higher than|larger than|over|above|past|>) ?(-?\d+(?:\.\d+)?)$/,
    ([, name = '', n], known) => compared(known, name, 'above', n),
  ],
  [
    /^(.+?) (?:is |gets |goes )?(?:less than|smaller than|lower than|fewer than|under|below|<) ?(-?\d+(?:\.\d+)?)$/,
    ([, name = '', n], known) => compared(known, name, 'below', n),
  ],
  [
    /^(.+?) (?:is )?(?:reaches|gets to|gets up to|hits|makes|at least|>=) ?(-?\d+(?:\.\d+)?)$/,
    // "Lives reaches 0": it counts down.
    ([, name = '', n], known) => compared(known, name, n === '0' ? '' : 'at least', n),
  ],
  [
    /^(.+?) (?:is )?(?:at most|<=|goes down to) ?(-?\d+(?:\.\d+)?)$/,
    ([, name = '', n], known) => compared(known, name, 'at most', n),
  ],
  [
    /^(.+?) (?:is exactly|is equal to|equals|is|are|==?) ?(-?\d+(?:\.\d+)?)$/,
    ([, name = '', n], known) => compared(known, name, '', n),
  ],

  // Touching
  [
    /^(.+?) (?:collects?|gets?|eats?|grabs?|takes?|picks? up|finds?|meets?|gets? to|bumps? into|runs? into|walks? into|crash(?:es)? into|goes into|reaches|steps? on|jumps? on|lands? on|stands? on) (?:the |a |an )?(.+)$/,
    ([, a = '', b = ''], { thing }) => (thing(a) && thing(b) ? [`${a} touches ${b}`] : null),
  ],
  [
    /^(.+?) (?:is|are|gets?) (?:far|far away|away) from (.+)$/,
    ([, a = '', b = '']) => [`${a} is within 100 of no ${b}`],
  ],

  // Time
  [
    /^(?:(?:the )?(?:game|level|scene|play|playing) (?:starts?|begins?|opens?|loads?)|(?:at )?(?:the )?(?:start|beginning)(?: of (?:the )?(?:game|level|scene|play))?)$/,
    () => ['the scene starts'],
  ],
  [
    /^(?:after|wait|in) (\d+(?:\.\d+)?) ?(?:seconds?|secs?|s)?$/,
    ([, n]) => [later(Number(n)), `every ${n} seconds`, { word: 'timer.finishes', with: {} }],
  ],
  [
    /^(\d+(?:\.\d+)?) ?(?:seconds?|secs?|s)(?: (?:have|has))? ?(?:pass|passed|passes|later|go by|gone by|after (?:the )?(?:start|game starts|beginning))$/,
    ([, n]) => [later(Number(n)), `every ${n} seconds`],
  ],
  [
    /^(?:the |my )?(?:time|timer|clock|countdown)(?: (?:(?:has |have )?(?:runs? out|ran out|ends?|ended|stops|stopped|finished|expired)|is up|is over|is done|is finished|goes off|went off|(?:reaches|is|hits|gets to|gets down to) 0)|'?s up)$|^(?:run|runs|ran|running) out of time$/,
    () => [{ word: 'timer.finishes', with: {} }],
  ],
  [/^(?:sometimes|maybe|perhaps|randomly|by chance|at random)$/, () => [{ word: 'random.chance', with: {} }]],
  [/^(\d+) ?(?:%|percent)(?: (?:chance|of the time))?$/, ([, n]) => [`with a ${n} % chance`]],

  // The rest
  [
    /^(.+?) (?:stops? moving|stops?|stands? still|is still|is standing still)$/,
    ([, who = ''], { thing }) => (thing(who) ? [`${who} is not moving`] : null),
  ],
  [
    /^(.+?) (?:is|are|gets?) (?:made|created|spawned|born|added)$|^(.+?) (?:spawns|shows up|arrives)$/,
    ([, a, b]) => [`${a ?? b} appears`],
  ],
]

const PEOPLE = '(?:(?:i|you|we|they|he|she|the player|player)(?: have| has)? )?'
/** Places by number: "50, 60", "(50, 60)", "x 50 y 60". */
const AT =
  '(?:position |place |point |coordinates? )?\\(?(?:x ?=? ?)?(-?\\d+) ?(?:,|and|y| ) ?(?:y ?=? ?)?(-?\\d+)\\)?'
const LOUD = /up|loud|high|raise/i
const DO: readonly Way[] = [
  // Places. Before anything that would read "put" as words to show.
  [
    new RegExp(
      `^(?:put|move|send|set|place|teleport|take|bring|warp|position|drop) (?!an? |another |new )(?:the )?(.+?) (?:to|at|on|in|back to) ${AT}$|^(?:make )?(.+?) (?:goes|go|moves?|teleports?|jumps?|warps?) to ${AT}$`,
    ),
    ([, a, xa, ya, b, xb, yb], { thing }) => {
      const who = thing(a ?? b ?? '')
      const [x, y] = [Number(xa ?? xb), Number(ya ?? yb)]
      return who ? [{ word: 'copy.moveTo', with: { who: { ref: who.id }, x, y } }] : null
    },
  ],
  [
    /^(?:put|move|send|place|teleport|bring) (?:the )?(.+?) (?:to|in|at|into)(?: the)? (?:middle|centre|center)(?: of (?:the )?(?:scene|screen|map|room|level|world))?$|^(?:centre|center) (?:the )?(.+)$/,
    ([, a, b], { thing }) => {
      const who = thing(a ?? b ?? '')
      const half = (side: string) => ({ f: `[scene.${side}] / 2` })
      return who
        ? [{ word: 'copy.moveTo', with: { who: { ref: who.id }, x: half('width'), y: half('height') } }]
        : null
    },
  ],
  [
    /^(?:(?:put|send|take|bring|move|teleport|place) (?:the )?(.+?) (?:back|home|back home)|(?:return|reset|restore) (?:the )?(.+?)|(?:make )?(?:the )?(.+?) (?:(?:goes|go|comes|come|returns?|moves?|gets) (?:back|home|back home)|starts? (?:over|again)))(?: to (?:the |its |his |her |their )?(?:start(?:ing)?|beginning|home|first|old|spawn|original)(?: (?:place|point|position|spot))?| to (?:its|his|her|their|the) (?:place|position|spot)| (?:to )?where .+? (?:was|were|started|began|came from))?$|^(?:put|send|take|bring|move|return|teleport) (?:the )?(.+?) (?:back )?to (?:the |its |his |her |their )?(?:start(?:ing)?|beginning|home|spawn)(?: (?:place|point|position|spot))?$/,
    ([, a, b, c, d], { thing }) => {
      const who = thing(a ?? b ?? c ?? d ?? '')
      return who ? [{ word: 'copy.sendHome', with: { who: { ref: who.id } } }] : null
    },
  ],
  [
    /^(?:stop|keep|prevent|block|don't let|do not let|never let) (?:the )?(.+?) (?:from )?(?:going |go |falling |fall |leaving |leave |getting |get |walking |walk |running |moving |to )?(?:off|out|out of|outside|outside of|past|over|leaving|leave|inside|in|on|within)(?: of)? (?:the )?(?:edges?|sides?|screen|scene|view|map|level|world|room|borders?)$/,
    ([, who = ''], { thing }) => (thing(who) ? [`keep ${who} inside the scene`] : null),
  ],
  [
    /^(?:put|move|send|place|teleport) (?:the )?(.+?) (?:to|in|into|at) (?:the )?(top|bottom|upper|lower)[ -](left|right)(?: (?:corner|edge|side))?(?: of .+)?$/,
    ([, name = '', down = '', across = ''], { thing }) => {
      const who = thing(name)
      if (!who) return null
      const ref = { ref: who.id }
      const x = across === 'left' ? 0 : { f: '[scene.width]' }
      const y = /top|upper/.test(down) ? 0 : { f: '[scene.height]' }
      const more = [{ word: 'copy.keepInside', with: { who: ref } }]
      return [{ word: 'copy.moveTo', with: { who: ref, x, y }, hint: 'and keep it inside the scene', more }]
    },
  ],
  [
    /^(?:put|move|send|set|bring) (?:everything|everybody|everyone|all(?: of)?(?: it| them)?) back(?: .+)?$|^everything (?:goes|go) back(?: .+)?$/,
    () => ['restart this scene'],
  ],
  // In front and behind
  [
    /^(?:put|move|bring|send|show|draw|place) (?:the )?(.+?) (on top|(?:to|at|in) (?:the )?(?:front|top)|in front of .+|above everything|over everything|behind(?: .+)?|underneath(?: everything)?|(?:to|at|in) (?:the )?(?:back|bottom))$/,
    ([, who = '', where = ''], { thing }) => {
      if (!thing(who)) return null
      return [/top|front|above|over/.test(where) ? `bring ${who} to the front` : `send ${who} to the back`]
    },
  ],
  [
    /^(?:drop|let go of|release|put down) (?:the )?(.+?)(?: (?:from|off|out of) .+)?$/,
    ([, name = ''], { thing }) => {
      const who = thing(name)
      return who ? [{ word: 'draggable.letGo', with: { who: { ref: who.id } } }] : null
    },
  ],
  // Stop, show, hide
  [
    /^(?:make |let |have |get |tell |ask |don't let |do not let |never let )?(?:the )?(.+?) (?:to )?(?:(?<=^(?:don't|do not|never) let .+ )(?:move|walk|run|go)|stops?|stand(?:s)? still|stays? still|stays? put|freezes?|halts?|stops? moving|stay there)$|^(?:stop|halt) (?:the )?(.+?) (?:from )?(?:moving|walking|running|going|flying|falling|there)$/,
    ([, a, b], { thing }) => {
      const who = a ?? b ?? ''
      return thing(who) ? [`stop ${who}`] : null
    },
  ],
  [
    /^(?:make |let |have )?(?:the )?(.+?) (?:to )?(?:re-?appears?|appears?|(?:shows?|pops?|turns?|comes?) up|shows?|comes? back)$|^un-?hide (?:the )?(.+)$/,
    ([, a, b], { thing }) => {
      const who = a ?? b ?? ''
      return thing(who) ? [`show ${who}`] : null
    },
  ],
  [
    /^(?:make |let )?(?:the )?(.+?) (?:to )?hides?$/,
    ([, who = ''], { thing }) => (thing(who) ? [`hide ${who}`] : null),
  ],
  [
    /^(?:take|throw|get|clear|send) (?:the )?(.+?) away$/,
    ([, who = ''], { thing }) => (thing(who) ? [`remove ${who}`, `hide ${who}`] : null),
  ],
  // Looking and throwing
  [
    /^(?:make )?(?:(.+?) )?(?:to )?(?:looks?|faces?|stares?|points?|aims?) (?:at|towards?|to) (?:the )?(.+)$|^turn (.+?) (?:to|towards?) (?:the )?(.+)$/,
    ([, a, b, c, d], { thing, player, hunter }) => {
      const whom = thing(b ?? d ?? '')
      const named = a ?? c
      const who = named ? thing(named) : player === whom && whom ? hunter(whom) : player
      return who && whom && who !== whom
        ? [{ word: 'copy.pointAt', with: { who: { ref: who.id }, target: { ref: whom.id } } }]
        : null
    },
  ],
  [
    /^(?:throw|kick|launch|shoot|fire|hit|fling|push|roll) (?:the )?(.+?)((?: (?:to the |in the |in |at |with |towards the )?(?:direction |speed )?(?:(?:of )?\d+|left|right|up|down|upwards?|downwards?))+)$/,
    ([all = '', name = '', rest = ''], { thing, isTouch }) => {
      const who = thing(name)
      const way = /left|right|up|down/i.exec(rest)?.[0].toLowerCase()
      const speed = /\d+/.exec(rest)?.[0]
      // "push crab right 20" is a step.
      if (!who || !way || (/^push/i.test(all) && (isTouch || speed === undefined || !/speed/i.test(rest))))
        return null
      const direction = { right: 0, down: 90, left: 180, up: 270 }[way] ?? 0
      return [
        {
          word: 'copy.launch',
          with: { who: { ref: who.id }, direction, ...(speed ? { speed: Number(speed) } : {}) },
        },
      ]
    },
  ],
  // The camera
  [
    /^(?:(?:the )?(?:camera|view) )?(?:zooms?|move (?:the )?camera) (?:(?:all the way|right|a bit|a little|slowly) )?(out|in|back|closer|away|further|farther)(?: (?:a (?:bit|little)|more|again|out|on .+))?$|^(?:make|get|bring|move) (?:the )?(?:view|camera|screen) (bigger|wider|closer|smaller)$|^(normal|usual|reset(?: the)?|no) zoom$/,
    ([, how, view = '', usual], { isZoomed }) => {
      const isIn = /^in|closer|smaller/.test(how ?? view)
      const zoom = isIn ? 150 : usual || isZoomed || how === 'back' ? 100 : 50
      return [{ word: 'camera.zoom', with: { zoom } }]
    },
  ],
  // Music
  [
    /^(?:set |change |turn |put )?(?:the )?(?:music(?:'s)? volume|volume(?: of (?:the )?music)?|music)(?: (?:to|at|up to|down to))? (\d+)(?: ?%| percent)?$/,
    ([, n]) => [{ word: 'music.setVolume', with: { volume: Number(n) } }],
  ],
  [
    /^(?:make |turn |play )?(?:the )?(?:music|song|volume|tune)(?: volume)?(?: to be| goes?| gets?| is)? (louder|quieter|softer|up|down|higher|lower|loud|quiet|soft)$|^(?:turn|bring) (up|down) (?:the )?(?:music|volume|song)(?: volume)?$|^(raise|lower) (?:the )?(?:music|volume|song)(?: volume)?$|^(louder|quieter|softer|loud|quiet|soft) music$/,
    ([, a, b, c, d]) => [
      { word: 'music.setVolume', with: { volume: LOUD.test(a ?? b ?? c ?? d ?? '') ? 100 : 25 } },
    ],
  ],
  [
    /^(?:play|start|put on|put|begin|do|make|have|add)(?: (?:a|an|the|some|my|another))? (.+)$|^(?:put|turn|switch)(?: (?:a|an|the|some|my))? (.+) on$/,
    ([all = '', a, b], { music, sound }) => {
      const typed = a ?? b ?? ''
      const isMusic = /\b(?:music|song|tune|melody|soundtrack)\b/i.test(typed)
      const name = typed
        .replace(/ again$/i, '')
        .replace(/\b(?:background |some )?(?:music|song|tune|melody|soundtrack)\b/gi, '')
        .trim()
      if (!isMusic && (sound(name) || !music(name))) return null
      const found = music(name)
      // "Make the music play faster"
      if (name !== '' && !found && (sound(name) || !/^(?:play|start|put on)\b/i.test(all))) return null
      return [{ word: 'music.play', with: found ? { music: found } : {} }]
    },
  ],
  // Words on a Thing that is made for them, and how somebody speaks
  [
    /^(?:set|change|make|update) (?:the )?(.+?)(?:'s (?:text|words))? (?:to|say|show|read|into) (?:the (?:text|words) )?(.+)$|^(?:say|write|show|put|display|print) (.+) (?:on|in|into) (?:the )?(.+)$/,
    ([, a, wordsA, wordsB, b], { thing, value }) => {
      const on = thing(a ?? b ?? '')
      const typedWords = wordsA ?? wordsB ?? ''
      // "Show score on the message" is the number, not the word.
      const held = value(typedWords)
      const words = held && !/["“]/.test(typedWords) ? `[${held}]` : typedWords
      if (!on || on.kind === 'picture' || thing(words)) return null
      return [{ word: 'text.set', with: { who: { ref: on.id }, text: unquoted(words) } }]
    },
  ],
  [
    /^(?:(.+?) )?(says?|asks?) (["“].+?["”])(?: (?:and|then|while|as|without) (.+))?$/,
    ([, name, how = '', words = '', rest], { thing, main }) => {
      const found = name ? thing(name) : undefined
      const by = found ? { ref: found.id } : name ? null : main
      if (!by) return null
      const goesOn =
        rest && /\b(?:goes|go|carr(?:y|ies)|keeps?|continues?|moves?) ?(?:on|going)?\b|without/i.test(rest)
      const freeze = goesOn ? { freeze: 'sceneCarriesOn' } : {}
      const word = /^ask/i.test(how) ? 'speech.ask' : 'speech.say'
      return [{ word, with: { who: by, text: unquoted(words), ...freeze } }]
    },
  ],
  [
    /^ask (?:me |the player |them |somebody )?(?:a |the )?(?:question|something)$/,
    (_, { main }) => (main ? [{ word: 'speech.ask', with: { who: main } }] : null),
  ],
  [
    /^(?:close|stop|end|finish|hide|shut)(?: (?:the|all))? (?:speech|speaking|talk|talking|dialogue|dialog|conversation|speech bubble|chat)$|^(?:stop talking|be quiet everybody)$/,
    () => ['stop the talking'],
  ],
  // Values that say yes or no
  [
    /^(open|close|shut|lock|unlock|fill|light|start|stop|(?:turn|switch) (?:on|off)) (?:the )?(.+)$|^(?:turn|switch|make|set|leave|keep) (?:the )?(.+?) (?:to )?(?:be )?(\p{L}+)$/u,
    ([, verb, a, b, state], { statement }) => {
      const now = state ?? STATE_OF[(verb ?? '').toLowerCase()] ?? ''
      const found = statement(a ?? b ?? '', now)
      return found ? [`mark that ${found}`] : null
    },
  ],
  [
    /^(?:the )?(.+?) (opens?|closes?|shuts?|locks?|unlocks?)$/,
    ([, about = '', verb = ''], { statement }) => {
      const found = statement(about, STATE_OF[verb.toLowerCase().replace(/s$/, '')] ?? '')
      return found ? [`mark that ${found}`] : null
    },
  ],
  // Back to what they start with
  [/^(?:reset|restart) (?:everything|all|it all|the (?:whole )?game)$/, () => ['restart the game']],
  [
    /^(?:(?:set|put|bring|take|move|turn) )?(?:the |my )?(.+?) (?:goes |go |comes |come )?back to (?:the |its |their )?(?:(-?\d+)|start(?:ing)?|beginning|normal|full|max|maximum)(?: (?:value|number|amount))?$|^(?:re)?start (?:the |my )?(.+?) (?:again |over )?(?:from|at) (-?\d+)$/,
    ([, nameA, nA, nameB, nB], known) => {
      const name = nameA ?? nameB ?? ''
      const n = nA ?? nB
      const to = known.thing(name) ? undefined : (n ?? known.start(name))
      return to === undefined ? null : set(known, name, String(to))
    },
  ],
  [
    /^(?:reset|restore|refill|fill up|get back|give(?: me| the player| them)? back)(?: all)?(?: the| my| your)? (.+?)(?: (?:back )?to (?:the |its )?(?:start|beginning|normal|full|max|maximum))?$/,
    ([, name = ''], known) => {
      const start = known.start(name)
      return start === undefined
        ? null
        : [`set ${known.value(name) ?? name.replace(/^the /i, '')} to ${start}`]
    },
  ],
  [
    /^(?:clear|delete|wipe|erase|reset|forget|remove)(?: all)?(?: the| my)? (?:saved|saves?|high ?-?scores?)(?: (?:values?|scores?|data|progress|games?|things|everything))?$/,
    (_, { value }) => (value('high score') ? null : ['forget all saved values']),
  ],
  [
    /^(?:reset|restart)(?: the)? (.+?)(?:'s)? path$|^(?:make )?(.+?) (?:starts?|begins?) (?:its|the|his|her) path (?:again|over)$/,
    ([, a, b], { thing }) => {
      const who = a ?? b ?? ''
      return thing(who) ? [`send ${who} back to the start of its path`] : null
    },
  ],
  // Looks
  [
    /^(?:replay|restart|play)(?: the)? (.+?)(?: (?:animation|look))? (?:on|of|for) (?:the )?(.+?)( again| from the (?:start|beginning))?$|^(?:make|change|turn|switch) (?:the )?(.+?)(?:'s (?:look|picture))? (?:to |into |look |be |show )?(?:the )?(.+)$/,
    ([all = '', a = '', whoA, again, whoB, b = ''], { thing, look }) => {
      const who = thing(whoA ?? whoB ?? '')
      const found = who && look(who, whoA === undefined ? b : a)
      if (!who || !found) return null
      const isAgain = /^re/i.test(all) || again
      return [
        {
          word: 'look.show',
          with: { who: { ref: who.id }, look: found, ...(isAgain ? { start: 'fromTheBeginning' } : {}) },
        },
      ]
    },
  ],
  [
    /^(speed up|slow down|pause|freeze|stop) (?:the )?(.+?)(?:'s)? (?:animation|look|picture)$|^(?:play|run|show) (?:the )?(.+?)(?:'s)? (?:animation|look) (faster|quicker|slower|at (\d+) ?%?(?: speed)?)$/,
    ([, how = '', a, b, way = '', n], { thing }) => {
      const who = thing(a ?? b ?? '')
      const isSlow = /slow/i.test(`${how}${way}`)
      const speed = n ? Number(n) : /pause|freeze|stop/i.test(how) ? 0 : isSlow ? 50 : 150
      return who ? [{ word: 'look.speed', with: { who: { ref: who.id }, speed } }] : null
    },
  ],
  [
    /^(set|change) (.+?)(?:'s)? (?:z|layer|depth|z-?order|order) (?:to|by) (-?\d+)$/,
    ([, how = '', name = '', n], { thing, isFlat }) => {
      const who = thing(name)
      if (!who || !isFlat) return null
      const filled = { who: { ref: who.id }, property: 'z' }
      return /^set/i.test(how)
        ? [{ word: 'copy.setProperty', with: { ...filled, to: Number(n) } }]
        : [{ word: 'copy.changeProperty', with: { ...filled, by: Number(n) } }]
    },
  ],
  [
    /^(?:make |turn )?(?:the )?(.+?) (?:is |goes |go |gets? )?(?:half |a bit |partly )?(?:transparent|see-? ?through|ghostly|faint)$/,
    ([, name = ''], { thing }) => {
      const who = thing(name)
      const with_ = who && { who: { ref: who.id }, property: 'opacity', to: 50 }
      return with_ ? [{ word: 'copy.setProperty', with: with_, hint: 'half see-through' }] : null
    },
  ],
  [
    /^(?:flip|mirror|turn|put|show|draw) (?:the )?(.+?) (horizontally|vertically|sideways|upside down|left to right)$|^make (?:the )?(.+?) (upside down)$/,
    ([, a, wayA = '', b, wayB = ''], { thing }) => {
      const who = thing(a ?? b ?? '')
      const property = /vert|upside/i.test(`${wayA}${wayB}`) ? 'flipY' : 'flipX'
      return who ? [{ word: 'copy.setProperty', with: { who: { ref: who.id }, property, to: true } }] : null
    },
  ],
  // Scenes
  [
    /^(?:restart|replay|reload|play|go (?:back )?to|open|load) (?:the )?((?:scene|level|room) ?\w+)(?: again)?$/,
    ([all = '', name = ''], { scene }) => {
      const isHere = scene.toLowerCase() === name.toLowerCase().replace(/^(?:level|room)/, 'scene')
      return isHere && /^re|again$/i.test(all)
        ? ['restart this scene']
        : /^(?:go|open|load)/i.test(all)
          ? null
          : [`go to scene ${name}`]
    },
  ],
  // How it ends
  [
    new RegExp(
      `^${PEOPLE}(?:wins?|won|victory|winner|complete[sd]? the game|beats? the game)(?: the)?(?: game)?$`,
    ),
    (_, known) => ending('won', known),
  ],
  [
    new RegExp(
      `^${PEOPLE}(?:loses?|lost|die|dies|died|(?:the )?game(?: is)? over|(?:am|are|is) dead|failed)(?: the)?(?: game)?$`,
    ),
    (_, known) => ending('lost', known),
  ],
  [
    /^(?:(?:end|finish|stop|quit|exit|close|complete)(?: the| this)? game|(?:the )?end(?: of (?:the )?game)?|(?:the )?game (?:ends?|stops?|finishes)|finish)$/,
    (_, known) => ending('neither', known),
  ],
  [
    /^(?:show|say|write|display|print|put)(?: (?:a |the )?(?:message|text|words)(?: saying)?)? ["“']?(you win|you won|game over|you lose|you lost|the end)["”']?!?$/,
    ([, said = ''], known) =>
      ending(/w[io]n/i.test(said) ? 'won' : /end/i.test(said) ? 'neither' : 'lost', known),
  ],

  [
    /^(?:set|start|put|begin)(?: the| a)? (?:timer|countdown|clock)(?: (?:to|for|at|of))? (\d+(?:\.\d+)?)(?: ?(?:seconds?|secs?|s))?$/,
    ([, n]) => [{ word: 'timer.start', with: { seconds: Number(n) } }],
  ],
  [
    /^(double|halve|triple)(?: the| my)? (.+)$/,
    ([, how = '', name = ''], { valueId }) => {
      const id = valueId(name)
      const by = { double: 2, triple: 3, halve: 0.5 }[how.toLowerCase()]
      return id ? [{ word: 'value.set', with: { value: { value: id }, to: { f: `[${id}] * ${by}` } } }] : null
    },
  ],
  [
    /^(?:spawn|create|make|add|drop)(?: (?:some|another))? ([2-5]) (?:more |new )?(.+?)(?: (?:somewhere|anywhere|randomly|(?:in|at) (?:a )?random (?:place|spot|position)s?))?$/,
    ([, n, name = ''], { thing }) => {
      const what = thing(name)
      if (!what) return null
      const one = { word: 'copy.createSomewhere', with: { thing: what.id } }
      const more = Array.from({ length: Number(n) - 1 }, () => one)
      return [{ ...one, hint: `${n} times`, more }]
    },
  ],
  [
    /^(?:make|add|new|another|spawn|create|bring|put|place)(?: (?:another|an?|the|some|new|one|more|in))* (.+?) (?:somewhere|anywhere|randomly|(?:in|at) (?:a )?random (?:place|spot|position)s?)(?: else| (?:in|on) the scene)?$/,
    ([all = '', name = ''], { thing }) => {
      const what = thing(name)
      const make = { word: 'copy.createSomewhere', with: { thing: what?.id ?? '' } }
      const move = { word: 'copy.moveSomewhere', with: { who: { ref: what?.id ?? '' } } }
      return what ? (/^(?:put|place) (?!an? |another )/i.test(all) ? [move, make] : [make]) : null
    },
  ],
  [
    /^(?:make|add|new|another|spawn|create|bring)(?: (?:another|an?|the|some|new|one|more|in))* (.+?)(?: again)?$/,
    ([, name = ''], { thing, isLoose, beside }) => {
      const what = thing(name)
      if (!what || !isLoose(what)) return null
      const at = beside(what)
      return [
        { word: 'copy.createSomewhere', with: { thing: what.id } },
        ...(at ? [{ word: 'copy.create', with: { thing: what.id, at } }] : []),
      ]
    },
  ],
  [/^(?:freeze|halt) (.+)$/, ([, who = ''], { thing }) => (thing(who) ? [`stop ${who}`] : null)],
  [
    /^(?:make |turn )?(.+?) (?:(?:go|become|turn|get)(?:e?s)? |is )?(in)?visible$/,
    ([, who = '', not], { thing }) => (thing(who) ? [`${not ? 'hide' : 'show'} ${who}`] : null),
  ],
  [
    /^(show|hide|bring back) (.+?)(?: (?:again|back))?$/,
    ([, how = '', who = ''], { thing, isPlain }) =>
      thing(who) && !isPlain ? [`${/hide/i.test(how) ? 'hide' : 'show'} ${who}`] : null,
  ],
  [
    /^(?:teleport|warp|send|take|bring|move|put) (.+?) (?:to|onto|on|at|into) (?:the )?(.+)$/,
    ([, who = '', where = ''], { thing }) =>
      thing(who) && thing(where) && thing(who) !== thing(where) ? [`move ${who} to ${where}`] : null,
  ],
  [
    /^(?:push|knock|throw|bounce|shove) (.+?) (?:back|away|backwards|off)$/,
    ([, who = ''], { thing, hunter }) => {
      const [pushed, from] = [thing(who), thing(who) && hunter(thing(who) as Thing)]
      if (!pushed || !from) return null
      const with_ = { who: { ref: pushed.id }, way: 'away', target: { ref: from.id } }
      return [{ word: 'copy.launchTowards', with: with_ }]
    },
  ],

  // Traits that do it by themselves
  [
    /^(?:make )?(?:the )?(?:camera|view|screen) (?:to )?(?:follows?|stays? (?:on|with)|moves? with|tracks?|goes with|on) (.+)$|^(?:follow|track|keep) (.+?) (?:with|on) (?:the )?(?:camera|view|screen)$/,
    ([, a, b], { thing }) => trait(thing(a ?? b ?? ''), 'cameraTarget'),
  ],
  [
    /^(?:make )?(?:the )?(?:camera|view|screen) (?:to )?(?:follows?|moves?|scrolls?)$|^(?:scroll|move)(?: the)? (?:camera|view|screen)$/,
    (_, { player }) => trait(player, 'cameraTarget'),
  ],
  [
    /^(?:make )?(?:(.+?) )?(?:to )?bounces?(?: (?:off|around|on|against|from)(?: (?:the )?(?:walls?|edges?|sides?|screen|scene|room))?)?$/,
    ([, who], { thing, it }) => trait(who ? thing(who) : it, 'bouncer'),
  ],
  [
    /^(?:make )?(?:(.+?) )?(?:to )?(?:chases?|hunts?|follows?|(?:goes|go|comes?|runs?|moves?|walks?) (?:after|towards?|to get)) (?:the )?(.+)$/,
    ([, who, whom = ''], { thing, hunter }) => {
      const target = thing(whom)
      const by = who ? thing(who) : target && hunter(target)
      if (!by || !target || by === target) return null
      return [
        ...trait(by, 'chaser', { target: target.id }, `, after ${target.name}`),
        `launch ${by.name} towards ${target.name}`,
      ]
    },
  ],
  [
    /^(?:make )?(?:(.+?) )?(?:to )?(?:runs?|flees?|goes|go|moves?|escapes?|gets?)(?: away)? from (?:the )?(.+)$/,
    ([, who, whom = ''], { thing, hunter }) => {
      const target = thing(whom)
      const by = who ? thing(who) : target && hunter(target)
      if (!by || !target || by === target) return null
      return [
        ...trait(by, 'chaser', { target: target.id, mode: 'away' }, `, away from ${target.name}`),
        `launch ${by.name} away from ${target.name}`,
      ]
    },
  ],

  // Shots
  [
    /^(?:(.+?) )?(?:(?:shoots?|fires?) (?:a |an |the |another )?|(?:throws?|launch(?:es)?) (?:a |an |another ))(.+?)(?: (?:at|to|towards) (?:the )?(.+))?$/,
    ([, by, what = '', at], { thing, player }) => {
      const [who, shot, whom] = [by ? thing(by) : player, thing(what), at ? thing(at) : undefined]
      if (!who || !shot || shot === who || (at && !whom)) return null
      const made: ThingRef = { ref: shot.id, as: 'new' }
      const more = whom
        ? { word: 'copy.launchTowards', with: { who: made, target: { ref: whom.id }, speed: 400 } }
        : { word: 'copy.launch', with: { who: made, direction: { f: `[${who.id}.direction]` }, speed: 400 } }
      return [
        {
          word: 'copy.create',
          with: { thing: shot.id, at: { ref: who.id } },
          hint: whom ? `and launch it towards ${whom.name}` : `and launch it the way ${who.name} goes`,
          more: [more],
        },
      ]
    },
  ],

  // Places
  [
    /^(?:put|move|place|send|teleport)?(?: ?(.+?))? ?(?:to|in|at|into|goes to|appears? (?:in|at|on))? ?(?:a |an |some )?(?:random|different)(?:ly)?(?: (?:place|spot|position|location|somewhere|places?))?$|^(?:put|move|place|send|teleport) ?(.+?)? ?(?:to )?(?:somewhere|anywhere)(?: else| random)?$/,
    ([, a, b], { thing, it }) => {
      const who = a ?? b
      const found = who ? thing(who) : it
      return found
        ? [
            {
              word: 'copy.moveSomewhere',
              with: { who: { ref: found.id } },
            },
          ]
        : null
    },
  ],
  [
    /^(?:(?:send|put|move|take|bring) )?(?:(.+?) )?(?:go(?:es)? |moves? |returns? |start(?:s)? )?(?:back )?(?:to |at |from )?(?:the |its |his |her |their |where it )(?:start(?:ed|ing (?:place|point|position))?|beginning)$/,
    ([, who], { thing, player }) => {
      const found = who && !/^(?:go|back|return|go back)$/i.test(who) ? thing(who) : player
      if (who && !found) return null
      return found
        ? [{ word: 'copy.sendHome', with: { who: { ref: found.id } } }, 'restart this scene']
        : ['restart this scene']
    },
  ],

  // Waiting
  [
    /^(?:wait|pause|delay|after|hold on)(?: for)? (\d+(?:\.\d+)?) ?(?:seconds?|secs?|s)?$/,
    ([, n], { timer }) => [
      {
        word: 'timer.start',
        with: { name: timer, seconds: Number(n) },
        hint: 'and put the rest in a rule below, for when it finishes',
        timer,
      },
    ],
  ],

  // Sound
  [
    /^(?:some |the )?music$/,
    (_, { music }) => {
      const found = music('')
      return [{ word: 'music.play', with: found ? { music: found } : {} }]
    },
  ],
  [
    /^(?:play|make|start)(?: (?:a|an|the|some|my))?(?: (.+?))? (?:sounds?|noises?|sound effects?|sfx)(?: (?:called |of |for |when )?(.+))?$/,
    ([, a, b], { sound }) => {
      const found = [b, a].flatMap((name) => (name && sound(name)) || [])[0]
      const named = `${a ?? ''}${b ?? ''}` !== ''
      return [
        {
          word: 'sound.play',
          with: found ? { sound: found } : {},
          ...(named && !found ? { hint: 'then choose or make the sound' } : {}),
        },
      ]
    },
  ],
  [
    /^(?:be quiet|make it quiet|quiet|silence|mute|stop (?:all )?(?:the )?(?:sounds?|noises?))$/,
    () => ['stop all sounds', 'stop the music'],
  ],
  [
    /^(?:stop|end|turn off|switch off) (?:the )?(?:song|tune|melody|music|background music)$/,
    () => ['stop the music'],
  ],

  // Words
  [
    /^(?:show |write |display |print |put |make |pop up )?(?:a |an |the |some )?(?:message|text|words|sign|label)(?: on (?:the )?screen)?(?: (?:that )?(?:says?|saying|reads?|reading|with|called))? (.+)$/,
    ([all = '', words = ''], known) => {
      // "Message read “Hi”" names a Thing of the game.
      const itself = /\b(?:message|sign|label)\b/i.exec(all)?.[0]
      if (known.thing(words) || (known.isPlain && itself && known.thing(itself))) return null
      return shown(known, unquoted(words))
    },
  ],

  // Speed
  [
    /^(?:go |run |move |get )?(?:speed up|faster|quicker|more speed|speeds? up)$/,
    (_, { player }) => quicker(player, true),
  ],
  [
    /^(?:go |run |move |get )?(?:slow down|slower|less speed|slows? down)$/,
    (_, { player }) => quicker(player, false),
  ],
  [
    /^(?:increase|raise|boost|double)(?: the)?(?: (.+?)(?:'s)?)? speed$/,
    ([, who], { thing, player }) => quicker(who ? thing(who) : player, true),
  ],
  [
    /^(?:decrease|reduce|lower|halve)(?: the)?(?: (.+?)(?:'s)?)? speed$/,
    ([, who], { thing, player }) => quicker(who ? thing(who) : player, false),
  ],
  // Values. A Thing of the same name is meant first.
  [
    /^(?:add|give(?: me| the player| them)?|get|gain|earn|win|score|plus)(?: (a|an|one|another|\d+))? (?!to )(.+)$/,
    ([, n, name = ''], known) =>
      known.thing(name) || (n === undefined && !known.value(name)) || / (?:to|at|in|on) /.test(name)
        ? null
        : sum(known, 'add', n, name),
  ],
  [/^add to (.+)$/, ([, name = ''], known) => sum(known, 'add', undefined, name)],
  [
    /^(?:take away|take off|lose|remove|minus|subtract|take)(?: (a|an|one|\d+))? (.+)$/,
    ([, n, name = ''], known) =>
      known.thing(name) || (n === undefined && !known.value(name)) || /\bfrom /i.test(name)
        ? null
        : sum(known, 'take', n, name),
  ],
  [
    /^(?:increase|raise|boost|up) (.+?)(?: by (\d+))?$/,
    ([, name = '', n], known) => sum(known, 'add', n, name),
  ],
  [
    /^(?:decrease|lower|reduce) (.+?)(?: by (\d+))?$/,
    ([, name = '', n], known) => sum(known, 'take', n, name),
  ],
  [
    /^(.+?) (?:goes up|go up|increases|rises|up|\+)(?: by)? ?(\d+)?$/,
    ([all = '', name = '', n], known) =>
      / up$/i.test(all) && !/goe?s? up$/i.test(all) && !known.value(name) ? null : sum(known, 'add', n, name),
  ],
  [
    /^(.+?) (?:goes down|go down|decreases|drops|down|-)(?: by)? ?(\d+)?$/,
    ([all = '', name = '', n], known) =>
      / down$/i.test(all) && !/goe?s? down$/i.test(all) && !known.value(name)
        ? null
        : sum(known, 'take', n, name),
  ],
  [
    /^(.+?) (?:=|becomes|is) ?(-?\d+)$|^(?:make|change|turn) (.+?) (?:to|be|into) (-?\d+)$/,
    ([, a, m, b, n], known) => set(known, a ?? b ?? '', m ?? n ?? '0'),
  ],
  [
    /^(?:reset|clear|empty) (.+)$/,
    ([, name = ''], known) => (/game|scene|level/.test(name) ? null : set(known, name, '0')),
  ],

  // Gone
  [
    /^(?:(?:make|let) )?(.+?) (?:disappears?|vanish(?:es)?|goes away|go away|dies?|gets? removed|is gone)$/,
    ([, who = ''], { thing }) => (thing(who) ? [`remove ${who}`, `hide ${who}`] : null),
  ],
  [
    /^(?:get rid of|take away|destroy|kill|eat|collect|pick up|clear|erase|pop) (.+)$/,
    ([, who = ''], { thing }) => (thing(who) ? [`remove ${who}`] : null),
  ],

  // Made
  [
    /^(.+?) (?:shoots?|fires?|throws?|drops?|lays?|spits?) (?:a |an |the )?(.+)$/,
    ([, who = '', what = ''], { thing }) => (thing(who) && thing(what) ? [`create ${what} at ${who}`] : null),
  ],
  [
    /^(?:make|add|new|another|spawn|bring|get|give me)(?: another| an?| new| one| more| in)* (.+)$/,
    ([, what = ''], { thing }) => {
      const found = thing(what)
      return found ? [{ word: 'copy.createAt', with: { thing: found.id } }] : null
    },
  ],

  // Moving
  [
    /^(?:move|push|walk) (.+?) (?:to the )?(right|left|up|down)(?: (?:by )?(\d+))?$|^(?:make )?(.+?) (?:moves?|goes|go|walks?|runs?|slides?) (?:to the )?(right|left|up|down)(?: (?:by )?(\d+))?$/,
    ([all = '', a, wayA, nA, b, wayB, nB], known) => {
      const name = a ?? b ?? ''
      const who = known.thing(name)
      const way = wayA ?? wayB ?? ''
      const [x, y] = TOWARDS[way] ?? [0, 0]
      const far = Number(nA ?? nB ?? 8)
      if (!who) return null
      const isStep = (nA ?? nB) !== undefined || known.isTouch
      const more = isStep ? [] : walking(who, x === 0, /^(?:move|push)\b/.test(all), known)
      return [...more, `move ${name} by ${x * far || 0}, ${y * far || 0}`]
    },
  ],
  [
    /^(?:make )?(.+?) (?:goes|go|moves?|teleports?|warps?|jumps?) to (.+)$/,
    ([, who = '', where = ''], { thing }) =>
      thing(who) && thing(where) ? [`move ${who} to ${where}`] : null,
  ],
  [
    /^(?:make )?(.+?) (?:follows?|chases?|hunts?|(?:goes|go|runs?|moves?) (?:after|towards?)) (.+)$/,
    ([, who = '', whom = ''], { thing }) =>
      thing(who) && thing(whom) ? [`launch ${who} towards ${whom}`] : null,
  ],
  [
    /^(?:make )?(.+?) (?:go(?:es)? |moves? |runs? |gets? |is )?(faster|quicker|slower)$/,
    ([, who = '', how], { thing }) => quicker(thing(who), how !== 'slower'),
  ],
  [
    /^(?:speed up|slow down) (.+)$/,
    ([all = '', who = ''], { thing }) => quicker(thing(who), all.startsWith('sp')),
  ],
  [
    /^(?:make )?(.+?) (?:turns? (?:a?round|back)|faces? the other way)$|^turn (.+?) (?:a?round|back)$|^(?:turn a?round|turn back|face the other way)$/,
    ([, a, b], { thing, player }) => {
      const who = (a ?? b) ? thing(a ?? b ?? '') : player
      if (!who) return null
      const with_ = { who: { ref: who.id }, direction: { f: `[${who.id}.direction] + 180` } }
      return [{ word: 'copy.turn', with: with_, hint: 'the other way' }, ...turning(who)]
    },
  ],
  [
    /^(?:make )?(.+?) (?:spins?|rotates?)(?: a?round)?$|^(?:spin|rotate) (.+?)(?: a?round)?$/,
    ([, a, b], { thing }) => turning(thing(a ?? b ?? '')),
  ],
  [
    /^(?:flip|mirror) (.+)$|^(?:make )?(.+?) flips?$/,
    ([, a, b], { thing }) => {
      const found = thing(a ?? b ?? '')
      return found
        ? [{ word: 'copy.setProperty', with: { who: { ref: found.id }, property: 'flipX', to: true } }]
        : null
    },
  ],
  [
    /^(?:make )?(.+?) (?:jumps?|hops?)$/,
    ([, name = ''], { thing, isFlat }) => {
      const who = thing(name)
      if (!who) return null
      if (who.traits.some(({ type }) => type === 'platformWalker')) return [`make ${who.name} jump`]
      return isFlat ? null : [`make ${name} hop`]
    },
  ],

  // Looks
  [
    /^(?:make )?(.+?) (?:gets? |is )?(?:bigger|larger|big|huge|giant|grows?)$|^(?:grow|enlarge) (.+)$/,
    ([, a, b], { thing }) => sized(thing(a ?? b ?? ''), 10),
  ],
  [
    /^(?:make )?(.+?) (?:gets? |is )?(?:smaller|small|tiny|little|shrinks?)$|^(?:shrink) (.+)$/,
    ([, a, b], { thing }) => sized(thing(a ?? b ?? ''), -10),
  ],
  [
    /^(?:make )?(.+?) (?:explodes?|blows? up|bursts?)$|^(?:explode|blow up) (.+)$/,
    ([, a, b], { thing }) => blast(thing(a ?? b ?? '')?.id),
  ],
  [/^(?:explode|explosion|boom|blow up)$/, (_, { main }) => blast(main?.ref)],
  [
    /^(?:change|switch|swap)(?: (.+?)(?:'s)?)? (?:picture|look|costume|sprite|image|drawing)$/,
    ([, who = ''], { thing }) => {
      const found = thing(who)
      return [{ word: 'look.show', with: found ? { who: { ref: found.id } } : {} }]
    },
  ],

  // Words
  [
    /^well done$/,
    ([all = ''], known) => [...shown(known, capital(all)), ...ending('won', known).slice(0, 1)],
  ],
  [
    /^(?:make )?(?:(.+?) )?(?:says?|shouts?|yells?) (?!…)(.+)$/,
    ([, who, words = ''], { thing, main }) => {
      // say crab "Hello"
      if (!who && /^[^\s"“]+ ["“]/.test(words)) return null
      const found = who ? thing(who) : undefined
      const by = found ? { ref: found.id } : who ? null : main
      return by ? [{ word: 'speech.say', with: { who: by, text: unquoted(words) } }] : null
    },
  ],
  [
    /^(?:show|write|display|print|put)(?: (?:some |the |a )?(?:text|words|message))?(?: (.+))?$/,
    ([all = '', words], known) => {
      // "show Flutter on Crumb"
      if (known.isPlain && /^(?:show|put)/i.test(all)) return null
      if (words === undefined) return /text|words|message/.test(all) ? shown(known, null) : null
      // "put crab upside down" is about the Crab, whatever is meant.
      const isNamed = [1, 2].some((n) => known.thing(words.split(' ').slice(0, n).join(' ')))
      // "Put the wind on" is no message either.
      const isOdd = /^put (?:the|a|an|some|my|every\w+) /i.test(all) && !/text|words|message/.test(all)
      return isOdd ||
        (isNamed && /^(?:put|show)/i.test(all)) ||
        known.thing(words.replace(/ (?:on|at|to|in) .*/, '')) ||
        / on /.test(words)
        ? null
        : shown(known, unquoted(words))
    },
  ],

  [
    /^play (?:a |an |the |some )?(.+)$/,
    ([, name = ''], { sound, isPlain }) => {
      const found = sound(name)
      if (!found && isPlain) return null
      return [
        { word: 'sound.play', with: found ? { sound: found } : {}, hint: 'then choose or make the sound' },
      ]
    },
  ],

  // Scenes and time
  [
    /^(?:(?:start|begin|try|play|go)(?: all)?(?: over| again| from the start)+|restart(?: the)? (?:level|scene))$/,
    () => ['restart this scene', 'restart the game'],
  ],
  [
    /^(?:go to|open|load|start|show) (?:the )?(?:level|room|scene) ?(\w+)$/,
    ([, name]) => [`go to scene ${name}`, 'go to scene'],
  ],
]

/** What a Value says after this has been done. */
const STATE_OF: Readonly<Record<string, string>> = {
  ...{ open: 'open', close: 'closed', shut: 'closed', lock: 'locked', unlock: 'unlocked', fill: 'full' },
  ...{ light: 'lit', start: 'on', stop: 'off', 'turn on': 'on', 'turn off': 'off' },
  ...{ 'switch on': 'on', 'switch off': 'off' },
}
const OPPOSITES: readonly (readonly [RegExp, RegExp])[] = [
  [/^open(?:ed)?$/, /^(?:closed?|shut)$/],
  [/^on$/, /^off$/],
  [/^(?:locked)$/, /^(?:unlocked)$/],
  [/^full$/, /^empty$/],
  [/^(?:alive|living)$/, /^dead$/],
  [/^awake$/, /^(?:asleep|sleeping)$/],
  [/^lit$/, /^(?:unlit|dark|out)$/],
  [/^ready$/, /^unready$/],
]
/** Does this mean what the Value says, or its opposite? Null: neither. */
export function sameState(state: string, own: string): boolean | null {
  const [a, b] = [state.toLowerCase(), own.toLowerCase()]
  if (a === b) return true
  for (const pair of OPPOSITES) {
    const [i, j] = [pair.findIndex((each) => each.test(a)), pair.findIndex((each) => each.test(b))]
    if (i >= 0 && j >= 0) return i === j
  }
  return null
}

const ending = (result: 'won' | 'lost' | 'neither', known: Known): Meant[] => [
  { word: 'game.end', with: { result } },
  ...(result === 'won' ? ['go to the next scene'] : ['restart this scene']),
  'restart the game',
  ...shown(known, { won: 'You win!', lost: 'Game over', neither: 'The end' }[result]),
]
/** Once, so many seconds after the scene starts. */
const later = (seconds: number): Say => ({
  word: 'value.compare',
  with: { left: { f: '[scene.time]' }, op: '>=', right: seconds },
  hint: `once, ${seconds} seconds after the scene starts`,
  once: true,
})
/**
 * Turns it on, and gives it first if the Thing has not got it. `settings`: what is asked for, and `about` says it. A
 * trait that is there with other settings gets these in the same rule.
 */
function trait(
  thing: Thing | undefined,
  type: TraitType,
  settings: Record<string, SettingData> = {},
  about = '',
): Meant[] {
  if (!thing) return []
  const on: Say = { word: 'trait.on', with: { trait: type, who: { ref: thing.id } } }
  const has = thing.traits.find((each) => each.type === type)
  if (has) {
    const own = (key: string) => has.settings[key] ?? TRAITS[type].settings[key]?.default
    const wanted = Object.entries({ ...(type === 'chaser' ? { mode: 'towards' } : {}), ...settings })
    const other = wanted.filter(([key, value]) => own(key) !== value)
    if (other.length === 0) return [on]
    // It is there with other settings, so the rule sets them as well.
    const who = { ref: thing.id }
    const more = other.map(([setting, to]) => ({
      word: 'trait.set',
      with: { who, trait: type, setting, to },
    }))
    return [{ ...on, hint: `and set it${about}`, more }]
  }
  return [
    {
      ...on,
      hint: `and give ${thing.name} the trait ${TRAITS[type].name}${about}`,
      need: { kind: 'trait', thing: thing.id, type, settings },
    },
  ]
}
/** "Crab walks right": a trait does that better than a rule, and beside one a rule would push it through walls. */
function walking(who: Thing, isUpright: boolean, isOrder: boolean, known: Known): Meant[] {
  const { played, isSideOn, arrows } = known
  const own = who.traits.find(({ type }) => TRAITS[type].mover)
  if (own) {
    const setting = (key: string) => own.settings[key] ?? TRAITS[own.type].settings[key]?.default
    const by = setting('controlledBy')
    if (by === 'rules') return []
    const already = (words: string) => [{ already: own.type, thing: who, words: `${words} already` }]
    if (own.type === 'platformWalker' && !isUpright)
      return already(by === 'patrol' ? 'walks back and forth by itself' : `walks with ${arrows(by)}`)
    const ways = setting('directions')
    if (own.type === 'topDownMover' && ways !== (isUpright ? 'leftRight' : 'upDown'))
      return already(`moves with ${arrows(by)}`)
    return []
  }
  // "Move Crab right" asks for just that.
  if (isOrder) return []
  if (played)
    return isSideOn && !isUpright
      ? trait(who, 'platformWalker', { controlledBy: 'patrol' }, ', to walk back and forth by itself')
      : []
  return trait(
    who,
    isSideOn && !isUpright ? 'platformWalker' : 'topDownMover',
    {},
    `, to move with ${arrows('player1')}`,
  )
}
/** Words that begin like something to do are no name for a Value: "Play sound pick". */
const VERBS =
  /^(?:add|appear|attack|be|bounce|break|bring|burst|change|chase|choose|click|close|collect|create|delete|destroy|die|disappear|do|draw|drop|eat|end|explode|fade|fall|fire|flip|fly|follow|freeze|get|give|go|grow|hide|hit|hop|jump|kill|launch|leave|let|look|lose|make|mark|move|open|pause|pick|play|point|press|push|put|raise|remove|reset|restart|roll|rotate|run|save|say|send|set|shake|shoot|show|shrink|slide|slow|spawn|speed|spin|start|stay|stop|swap|switch|take|talk|teleport|throw|touch|turn|wait|walk|win|write|zoom)(?:s|es|ing)?\b/i
const LITTLE = /^(?:it|he|she|they|there|this|that|i|you|we|when|if|after|before|every|all|no|not)\b/i
export const mayBeValue = (name: string): boolean =>
  !VERBS.test(name.trim()) &&
  // "Add a new scene" is no number.
  !/^(?:new|another) |^scenes?$|\b(?:not|is|are)\b/i.test(name.trim()) &&
  !LITTLE.test(name.trim()) &&
  !/\b(?:it|them|sound|colou?r|camera|timer)\b/i.test(name) &&
  // "From lives", "Size of torch"
  !/\b(?:from|to|of|the|by|at|in|into|on|with|for|than|as)\b/i.test(name)

const pressed = (control: string | undefined, word: string): Meant[] | null =>
  control ? [{ word, with: { control } }] : null
const compared = ({ thing, value, isGuess }: Known, name: string, how: string, n = '0'): Meant[] | null =>
  thing(name) || !(value(name) || (!isGuess && mayBeValue(name)))
    ? null
    : [`${value(name) ?? name} is ${how ? `${how} ` : ''}${n}`]
function sum(
  { thing, value, isGuess }: Known,
  how: 'add' | 'take',
  n: string | undefined,
  name: string,
): Meant[] | null {
  if (thing(name) || !(value(name) || (!isGuess && mayBeValue(name)))) return null
  return [`${how} ${amount(n)} ${how === 'add' ? 'to' : 'from'} ${value(name) ?? name}`]
}
const set = ({ thing, value, isGuess }: Known, name: string, n: string): Meant[] | null =>
  thing(name) || !(value(name) || (!isGuess && mayBeValue(name)))
    ? null
    : [`set ${value(name) ?? name} to ${n}`]
const turning = (thing: Thing | undefined): Meant[] =>
  thing
    ? [
        {
          word: 'copy.changeProperty',
          with: { who: { ref: thing.id }, property: 'angle', by: 10 },
          hint: '10 degrees each time the rule runs',
        },
      ]
    : []
const sized = (thing: Thing | undefined, by: number): Meant[] | null =>
  thing ? [{ word: 'copy.changeProperty', with: { who: { ref: thing.id }, property: 'size', by } }] : null
const blast = (at: ThingRef['ref'] | undefined): Meant[] => [
  { word: 'effect.burst', with: { preset: 'spark', ...(at ? { at: { ref: at } } : {}) } },
]
/** Written on a Thing made of words, else on one that is made for it, else said by somebody. */
function shown({ text, main }: Known, words: string | null): Meant[] {
  const filled: Params = words === null ? {} : { text: words }
  const say: Meant[] = main ? [{ word: 'speech.say', with: { who: main, ...filled } }] : []
  if (text) return [{ word: 'text.set', with: { who: text, ...filled } }, ...say]
  return [
    {
      word: 'text.set',
      with: { who: { ref: NEW_THING }, ...filled },
      hint: 'and place a Thing for it, empty until then',
      need: { kind: 'words' },
    },
    ...say,
  ]
}
/** How fast its own way of moving is, else how fast it moves now. */
function quicker(thing: Thing | undefined, isFaster: boolean): Meant[] | null {
  if (!thing) return null
  const who: Param = { ref: thing.id }
  for (const { type } of thing.traits) {
    const setting = Object.keys(TRAITS[type].settings).find((name) => /speed$/i.test(name))
    if (!setting) continue
    const own = thing.traits.find((each) => each.type === type)?.settings[setting]
    const now = Number(own ?? TRAITS[type].settings[setting]?.default)
    const to = Math.round(now * (isFaster ? 1.5 : 0.6))
    return [
      {
        word: 'trait.set',
        with: { who, trait: type, setting, to },
        hint: `it is ${now} now`,
      },
    ]
  }
  return [{ word: 'copy.changeProperty', with: { who, property: 'speedX', by: isFaster ? 10 : -10 } }]
}
/** Every word that these ways of saying things know, for spelling. */
export const everydayWords = (side: Side): string[] =>
  (side === 'when' ? WHEN : DO).flatMap(
    ([{ source }]) => source.replace(/\\[a-zA-Z]|\\p\{\w+\}/g, ' ').match(/[a-z]{3,}/g) ?? [],
  )
const unquoted = (words: string) => words.replace(/^["“'‘]|["”'’]$/g, '')

const tidy = (typed: string): string =>
  typed
    .trim()
    .replaceAll('’', "'")
    .replace(/\s*(>=|<=|==?|[<>+])\s*/g, ' $1 ')
    .replace(/\s+/g, ' ')
    .replace(/\b(more|less|fewer|greater|bigger|smaller|higher|lower|larger) then\b/gi, '$1 than')
    .replace(/\b(?:is |are )?equals? (?:to |at |with |as )?(?=-?\d)/gi, 'is ')
    .replace(/\b(?:not|no) (less|fewer|lower|smaller) than\b/gi, 'at least')
    .replace(/\b(?:not|no) (more|greater|bigger|higher|larger) than\b/gi, 'at most')
    .replace(
      /^(?:when|whenever|if|once|as soon as|as long as|while|(?:the moment|each time|every time)(?: that)?|then|please)\s+/i,
      '',
    )
    .replace(/[,.;:!?]+$/, '')
    .trim()

const NUMBERS = ['zero', '', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten']
const NUMBER_WORDS = /\b(?:zero|two|three|four|five|six|seven|eight|nine|ten)\b/gi
/** "at least ten" is "at least 10", unless the game has a Ten. */
export const numbered = (typed: string, names: ReadonlySet<string>): string => {
  const [, first = typed, rest = ''] =
    /^(.*?)(["“].*|\b(?:says?|saying|shouts?|writes?|reads?|asks?|message|called|named)\b.*)$/is.exec(
      typed,
    ) ?? []
  return (
    first.replace(NUMBER_WORDS, (word) =>
      names.has(word.toLowerCase()) ? word : String(NUMBERS.indexOf(word.toLowerCase())),
    ) + rest
  )
}
/** "make it bigger" with the name it stands for. What somebody says or writes keeps its own words. */
export function named(typed: string, known: Known): string {
  const [, first = '', rest = ''] =
    /^(.*?)(\b(?:says?|saying|shouts?|write|reads?|message|show (?!it\b|him\b|her\b|them\b)).*)?$/is.exec(
      typed,
    ) ?? []
  const put = (text: string, words: RegExp, thing: Thing | undefined) =>
    thing
      ? text.replace(words, (all) => (known.thing(all.trim().replace(/^the /i, '')) ? all : thing.name))
      : text
  // "make it quiet" is about the game.
  const its = /^make it (?:quiet|silent|stop|end)\b/i.test(first)
    ? first
    : put(first, /\b(?:it|him|her|them)\b/gi, known.it ?? known.player)
  const said = put(its, /\b(?:(?:the |my )?(?:player|hero|character)|me|myself)\b/gi, known.player)
  return said.replace(NUMBER_WORDS, (word) => String(NUMBERS.indexOf(word.toLowerCase()))) + rest
}
/** Without the words that change nothing: "hide crab now", "just stop please". */
export const plainly = (text: string): string => {
  // What somebody says or reads stays as it is.
  if (/\b(?:says?|saying|shouts?|asks?|writes?|reads?|prints?|message|text)\b|["“]/i.test(text)) return text
  const less = text
    .replace(/\b(is|are|was|do|does|did|has|have)n't\b/gi, '$1 not')
    .replace(
      /^(?:please|just|now|and|also|simply|immediately|suddenly|i want to|i want|can you|can we|could you|let's) /i,
      '',
    )
    .replace(
      / (?:now|please|right now|right away|straight away|at once|immediately|instantly|suddenly|quickly|as well|too|for me)$/i,
      '',
    )
  return less === text || less === '' ? text : plainly(less)
}
/** What this may mean, best first. Nothing, if the catalogue's own words are all there is. */
export function meantBy(typed: string, known: Known): Meant[] {
  const said = plainly(tidy(typed))
  // "Crab should follow Star" is an order. As a condition, "Crab can jump" may be a Value.
  const text =
    known.side === 'do'
      ? said
          .replace(/ (?:tries|try|wants|starts|begins) to catch /i, ' chases ')
          .replace(
            / (?:should|must|will|can|has to|have to|needs to|wants to|tries to|starts to|begins to) (?!be )/i,
            ' ',
          )
      : said
  if (text === '') return []
  const read = (said: string, known_ = known): Meant[] => {
    for (const [pattern, say] of known.side === 'when' ? WHEN : DO) {
      // Read without regard to capitals; the words someone wants to see on the screen keep theirs.
      const found = new RegExp(pattern.source, 'iu').exec(said)
      const meant = found && say([...found], known_)
      if (meant && meant.length > 0) return meant
    }
    return []
  }
  // "the player wins" is about the game, not about a Thing.
  const isEnding = /^(?:the )?player (?:has |have )?(?:wins?|won|loses?|lost|dies?|died|is dead)$/i.test(text)
  // So is "the player clicks the mouse", about whoever plays.
  const isPointing =
    known.side === 'when' &&
    /^(?:the )?player (?:is )?(?:click|tap|hold|press|push|let|release|lift|stop|keep)\w*\b/i.test(text) &&
    /\b(?:mouse|pointer|cursor|finger|screen)\b|(?:clicks?|taps?)$/i.test(text)
  const whole = isEnding || isPointing ? text : named(text, known)
  const first = read(whole)
  // "make crab jump again" is the same as without its last word, if that is all there is.
  const once = / again$/i.test(whole) ? whole.replace(/ again$/i, '') : whole
  const less = first.length === 0 && once !== whole ? read(once) : []
  const meant = first.length + less.length > 0 ? [...first, ...less] : once !== tidy(typed) ? [once] : []
  // "it" may be the other one of the two.
  const other = known.player && whole !== text ? read(named(text, { ...known, it: known.player })) : []
  if (meant.length > 0) return [...meant, ...other]
  // "move left": who, if not the one the player moves?
  if (known.isPlain || !known.player) return []
  return read(`${known.player.name} ${whole}`, { ...known, isGuess: true })
}

/** Half of this can be done, but then the other half would be missed. */
export const isNever = (typed: string): boolean =>
  /\b(?:sound|music|song|play)\b.*\b(?:backwards?|in reverse)$|^(?:make |turn )?(?:the )?sounds? .*\b(?:louder|quieter|up|down|softer)$/i.test(
    tidy(typed),
  )
/** What people ask for that no rule can say yet, and what comes near. Asked only when nothing was found. */
const NOT_YET: readonly [RegExp, string][] = [
  [
    /\b(?:turns?|changes?|transforms?|becomes?|morphs?) (?:in)?to (?:an? )?\p{L}+/iu,
    'turn one Thing into another. Remove it, and create the other one in its place.',
  ],
  [
    /\b(?:half|most|some) of (?:the )?|\b(?:all|every\w*) (?:\p{L}+ )?(?:but|except)\b|\bexcept\b/iu,
    'pick out only a part of them. It can pick the nearest, or all.',
  ],
  [
    /\b(?:twice|thrice|\d+ times|times in a row|(?:second|third) time)\b/i,
    'count how often something happened. Add 1 to a Value each time, and ask about that Value.',
  ],
  [/\bbetween\b/i, 'ask whether somebody is between two others. It can ask who is near.'],
  [/\b(?:even|odd)\b/i, 'ask whether a number is even or odd in words. A sum such as mod(Score, 2) can.'],
  [
    /\b(?:swim|swims|dance|dances|sing|sings|laugh|laughs|cry|cries|wave|waves|blink|blinks|smile|smiles|wink|winks|clap|claps|sneeze|sneezes)\b/i,
    'draw a movement by itself. Draw a Look for it, and a rule can show that Look.',
  ],
  [
    /\b(?:rain|rains|raining|snow|snows|snowing|weather|thunder|lightning|sunny|sun|wind|night|dark|daytime)\b/i,
    'make weather, or day and night. Things that you draw can fall, and a scene has a colour.',
  ],
  [
    /\b(?:microphone|webcam|photo|gps|vibrates?|vibration|tilts?|shakes? (?:the |my )?phone|shout(?:s|ing)? at)\b/i,
    'use the camera, the microphone or the movement of a phone.',
  ],
  [
    /\b(?:online|internet|chat|multiplayer|other computer|high ?scores?|leader ?board)\b/i,
    'speak to other computers.',
  ],
  [/\b(?:3d|first person|vr)\b/i, 'show the game in 3D.'],
]
export function notYet(typed: string): string | null {
  const text = tidy(typed)
  const found = NOT_YET.find(([asked]) => asked.test(text))
  return found ? `Knockabout cannot do that yet: a rule cannot ${found[1]}` : null
}
/** What to say when no phrase fits because no rule can do it, or not here. */
export function cannot(typed: string, known: Known): string | null {
  const text = tidy(typed).toLowerCase()
  if (known.side === 'when') {
    const key =
      /^(?:(?:i |you |the player )?(?:press(?:es)?|push(?:es)?|hit|tap|hold)(?: down)? )?(.+?)(?: is| gets)?(?: pressed| held| down)?$/.exec(
        text,
      )?.[1]
    if (!known.hasLooks && /\b(?:animation|look|picture)\b/.test(text))
      return 'Nothing here has a second Look yet. Draw one in Details, and a rule can wait for its end.'
    const [, scene] =
      /\b(?:scene|level) (?:number )?(\d+)\b/.exec(
        text.replace(/\b(\p{L}+) (scene|level)\b/u, (all, order, kind) =>
          placeOf(order) ? `${kind} ${placeOf(order)}` : all,
        ),
      ) ?? []
    if (
      scene &&
      known.scene !== '' &&
      !known.scene.endsWith(` ${scene}`) &&
      /\b(?:start|beg[ia]n|open|enter)/.test(text)
    )
      return `This rule belongs to ${known.scene}. Go to the other scene, and say “the scene starts” in a rule there.`
    const bare = key ? bareKey(key) : ''
    if (isKey(bare) && !known.control(bare))
      return `No control of this game uses ${bare.length === 1 ? bare.toUpperCase() : capital(bare)}. You can give it to one in Project.`
    return null
  }
  if (/\bpause\b/.test(text) || /\bfreeze (?:the )?(?:game|scene|screen)\b/.test(text))
    return 'A rule cannot pause the game. The player can, with the control for Pause.'
  const jumps = /^(?:make )?(?:(.+?) )?(?:to )?(?:jumps?|leaps?)$/.exec(named(text, known).toLowerCase())
  const jumper = jumps && (jumps[1] ? known.thing(jumps[1]) : known.player)
  if (jumper && known.isFlat && !jumper.traits.some(({ type }) => type === 'platformWalker'))
    return `${jumper.name} can do that with the trait Platform Walker. Add it in Details.`
  if (/\bsave\b/.test(text))
    return 'A rule cannot save the game. In Project, a Value can be kept for the next time.'
  if (/\b(?:backwards?|in reverse)\b/.test(text) && /\b(?:sound|music|song|play)\b/.test(text))
    return 'A rule cannot play a sound backwards. Turn it round where the sound is made.'
  if (/^(?:make |turn )?(?:the )?sounds? .*\b(?:louder|quieter|up|down|softer)$/.test(text))
    return 'Each “play sound” has its own volume. A rule can also set the volume of the music.'
  if (/^(?:add|make|build|create|new)(?: an?| another| new)* (?:scene|level|room)s?$/.test(text))
    return 'A rule cannot make a scene. Add one in Scenes, and a rule can go to it.'
  if (
    !known.isAnimated &&
    /\b(?:animation|look)\b/.test(text) &&
    /\b(?:speed|faster|slower|slow|\d+ ?%)/.test(text)
  )
    return 'No Look here has more than one picture yet, so there is nothing to play faster or slower.'
  if (/\bcamera\b|\bscroll\b/.test(text))
    return 'Say whom the camera should follow, such as “camera follows the player”.'
  if (/\bcolou?rs?\b|\b(?:red|blue|green|yellow|pink|purple|orange|black|white)\b/.test(text))
    return 'A rule cannot change a colour. Draw a second Look, and a rule can show it.'
  if (!known.hasLooks && /\b(?:picture|look|costume|sprite|image)\b/.test(text))
    return 'Nothing here has a second Look yet. Draw one in Details, and a rule can show it.'
  return null
}
