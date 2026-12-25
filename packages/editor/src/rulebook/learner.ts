// "Crab touch the apple", "i lost one life", "more apples": what people type who are learning English, or who are six.
// Says the same in the words that everyday.ts and the catalogue know. It is asked only when those found nothing certain,
// so it may be bold about grammar, but it never adds anything that was not meant.
import type { Known } from './everyday.ts'

/** What is known of the game, besides what everyday.ts asks. */
export interface Learnt extends Known {
  /** Names of Things that are pictures, and those of buttons. */
  pictures: readonly string[]
  buttons: readonly string[]
  /** And of those that are only words. */
  texts: readonly string[]
  /** Names of the Values of the game and of this scene. */
  values: readonly string[]
}

const COMPARED: Readonly<Record<string, string>> = {
  ...{ big: 'bigger', large: 'bigger', huge: 'bigger', giant: 'bigger', small: 'smaller', little: 'smaller' },
  ...{
    tiny: 'smaller',
    fast: 'faster',
    quick: 'faster',
    quickly: 'faster',
    slow: 'slower',
    slowly: 'slower',
  },
  ...{ high: 'higher', low: 'lower', much: 'more', loud: 'louder', quiet: 'quieter' },
}
const THE = '(?:(?:the|a|an|my|this|that|these|those|his|her|its) )?'
const START = '(?:start|starting|begin|beginning|begining|first)(?: (?:place|point|position|spot))?'
/** What two things do when they meet, however it is written. */
const MEETS =
  '(?:touch|hit|bump|collide|crash|catch|caught|take|took|taken|get|got|eat|ate|eaten|grab|reach|meet|met|find|found|collect|pick(?: up)?|kiss|bite|attack|enter|join|knock|run into|bang|smash|step|fall|land|arrive|come|go|contact|cross)(?:e?s|p?ed|t?ing)?'
const LINK = '(?: (?:to|with|in|at|on|into|against|onto|over|of|by|and|inside|the top of|top of))*'
const NONE =
  '(?:finish|finished|gone|dead|over|eaten|collected|disappeared|disappear|out|removed|ended|taken|empty|vanished|died|die|end|finishes|ends|zero|0)'
const SCREEN = '(?:screen|scene|picture|map|window|display|game|world|view|edge|border|limit)'
const POINTS = '(?:points?|score|scores|pts?)'
const LIVES = '(?:lifes?|lives?|hearts?)'
const SPEAKS =
  /\b(?:says?|said|tells?|told|speaks?|talks?|shouts?|writes?|wrote|reads?|prints?|message|text|asks?)\b|["“]/i
const ORDINAL: Readonly<Record<string, string>> = { first: '1', second: '2', third: '3', last: '' }

type Rewrite = (text: string, known: Learnt) => string | null
const by =
  (pattern: RegExp, give: (found: readonly string[], known: Learnt) => string | null): Rewrite =>
  (text, known) => {
    const found = pattern.exec(text)
    return (
      found &&
      give(
        [...found].map((each) => each ?? ''),
        known,
      )
    )
  }
const re = (source: string) => new RegExp(`^(?:${source})$`, 'iu')

/** "Bat" for "the bat", "bats", "i". */
function who(name: string, known: Learnt): string | undefined {
  const bare = name.trim().replace(/^(?:(?:the|a|an|my|this|that|these|those|all|one|some) )+/i, '')
  if (/^(?:i|me|we|you|he|she|it|him|her|player|the player|my player)$/i.test(bare)) {
    return /^(?:he|she|it|him|her)$/i.test(bare) ? (known.it ?? known.player)?.name : known.player?.name
  }
  return known.thing(bare)?.name
}
const isPicture = (name: string | undefined, known: Learnt): name is string =>
  name !== undefined && known.pictures.includes(name)
/** "Score" for "points", "Lives" for "life", or a Value by its name. */
function what(name: string, known: Learnt): string | undefined {
  const bare = name.trim().replace(/^(?:(?:the|a|an|my|your|of|more|extra|any) )+/i, '')
  if (re(POINTS).test(bare)) return known.value('score')
  if (re(LIVES).test(bare)) return known.value('lives')
  return known.value(bare)
}
const two = (
  [, a = '', b = '']: readonly string[],
  known: Learnt,
  say: (a: string, b: string) => string,
): string | null => {
  const [x, y] = [who(a === '' ? 'i' : a, known), who(b, known)]
  return isPicture(x, known) && isPicture(y, known) && x !== y ? say(x, y) : null
}

/** Grammar that means the same on both sides. */
function smooth(text: string, known: Learnt): string {
  let out = text
    .trim()
    .replaceAll('’', "'")
    .replace(/\s+/g, ' ')
    .replace(/\bu\b/gi, 'you')
    .replace(/\b(is|are|does|do|did|has|have|was)nt\b/gi, '$1 not')
    .replace(/\b(?:cant|wont)\b/gi, 'does not')
    .replace(/[.!?,;:]+$/, '')
    .replace(/^(?:when|whenever|if|then|please|and|now|so)(?: that)? /i, '')
  if (SPEAKS.test(out)) return out
  out = out
    .replace(
      /\b(?:do not|don't|dont|does not|doesn't|doesnt|did not|didn't|not to|no) (?=(?:move|walk|touch|see|show|have|stop|follow)\b)/gi,
      'not ',
    )
    .replace(
      /\b(?:very|really|super|a lot|lot|so much|too much|immediately|quickly now|always now|please)\b ?/gi,
      (all) => (/^a lot|^lot/i.test(all) ? all : ''),
    )
    .replace(
      /\bmore (big|large|small|little|fast|quick|quickly|slow|slowly|high|low|loud|quiet)\b/gi,
      (_, each: string) => COMPARED[each.toLowerCase()] ?? each,
    )
    .replace(
      /\b(bigger|smaller|faster|slower|higher|lower|more|less) (?:of|that|then|to|from|as) (?=\d)/gi,
      '$1 than ',
    )
    .replace(
      /\b(?:must|have to|has to|need to|needs to|should|can|will|want to|wants to|going to|gonna)(?: to)? (?=\w)/gi,
      '',
    )
    .trim()
  // "Crab he hit the bat"
  for (const name of known.pictures)
    out = out.replace(new RegExp(`\\b${escaped(name)} (?:he|she|it|they) (?=\\w)`, 'gi'), `${name} `)
  return out
}
const escaped = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

const WHEN: readonly Rewrite[] = [
  // Mouse and keys
  by(
    re(`${THE}button (?:(?:is|are|was|get|gets) )?(?:push|press|click|tap|hit|use)(?:e?s|ed|t?ing)?`),
    (_, known) => (known.buttons.length === 1 ? `the button ${known.buttons[0]} is pressed` : null),
  ),
  by(
    re(
      `(?:i |we |you )?(?:(?:make|do|with|use) )?${THE}(?:mouse|finger|pointer)?(?: button)? ?(?:is |are )?(?:click|clic|press|push|tap|touch|down)(?:e?s|ed|ing)?(?: (?:on|in|at|to|with|the|a|my))* ?(?:${SCREEN}|mouse|finger|anywhere|somewhere|here)?`,
    ),
    ([all = '']) =>
      /mouse|finger|pointer|screen|anywhere|somewhere|here|^(?:i |we |you )?(?:click|tap)/i.test(all)
        ? 'the pointer is pressed'
        : null,
  ),
  by(
    re(
      `(?:(?:i|you|we|${THE}player|he|she)(?: (?:am|is|are|was))? )?(?:push|press|hit|use|tap|touch|type|click|clic|put|clik)(?:e?s|ed|ing)?(?: (?:on|in|to|at|down|with|over))* ${THE}(?:button |key |letter )?(.+?)(?: (?:button|key|bar|letter))?`,
    ),
    ([all = '', name = ''], known) => {
      const [onlyButton] = known.buttons
      if (/^(?:button|the button|a button)$/i.test(name) || (name === '' && /button/i.test(all)))
        return known.buttons.length === 1 ? `the button ${onlyButton} is pressed` : null
      const found = known.thing(name)?.name
      if (found && known.buttons.includes(found)) return `the button ${found} is pressed`
      if (/^(?:mouse|the mouse|screen|finger|here)$/i.test(name)) return 'the pointer is pressed'
      if (isPicture(found, known)) {
        const isTouch = /\btouch/i.test(all) && known.player?.name !== found
        return isTouch && known.player
          ? `${known.player.name} touches ${found}`
          : `the pointer presses ${found}`
      }
      const key = keyOf(name)
      return /\btouch/i.test(all) && !known.control(key) ? null : `${key} is pressed`
    },
  ),
  by(
    re(
      `${THE}(?:key |button )?(space|spacebar|space bar|enter|(?:arrow |key )?(?:up|down|left|right)(?: arrow| key)*)(?: (?:is |are )?(?:push|pushed|pushing|press|pressed|pressing|presses|down|hit|key|click|clicked|used))?`,
    ),
    ([, key = '']) => `${keyOf(key)} is pressed`,
  ),
  by(
    re(
      `(?:(?:i|you|we) (?:am |are )?)?(?:hold|holding|keep|keeping|stay|staying)(?: (?:on|down|press|pressing|push|pushing|in))* ${THE}(?:key |button )?(.+?)(?: (?:key|button|bar|down))*`,
    ),
    ([, key = '']) => (/mouse|finger/i.test(key) ? 'the pointer is held down' : `${keyOf(key)} is held`),
  ),
  by(
    re(
      `${THE}(.+?) (?:is |are |was |get |gets )?(?:push|pushed|pushing|press|pressed|pressing|presses|click|clicked|clicking|tap|tapped|touched|hit)`,
    ),
    ([, name = ''], known) => {
      const found = known.thing(name)?.name
      if (!found) return /^mouse$/i.test(name) ? 'the pointer is pressed' : null
      return known.buttons.includes(found) ? `the button ${found} is pressed` : `the pointer presses ${found}`
    },
  ),
  by(
    re(
      `${THE}(?:mouse|pointer|cursor|finger) (?:is |go |goes |comes |pass |passes )?(?:on|over|above|in|at|touch|touches|to)(?: top of)? ${THE}(.+)`,
    ),
    ([, name = ''], known) => (known.thing(name) ? `the pointer is over ${known.thing(name)?.name}` : null),
  ),

  // Two of them
  by(
    re(
      `(?:i |we |crab )?(?:(?:have |has )?(?:eat|ate|eaten|catch|caught|took|take|taken|collect|collected|got|get|find|found|kill|killed|lose|loose|lost|loses)) (?:all|every|each)(?: of)?(?: the| my)? (.+)`,
    ),
    ([, name = ''], known) => noneOf(name, known),
  ),
  by(re(`(.+?) (?:is |are |be )?(?:not |never )(?:to )?(?:${MEETS}|on|in)${LINK} (.+)`), (found, known) =>
    two(found, known, (a, b) => `${a} is not touching ${b}`),
  ),
  by(
    re(
      `(.+?) (?:is |are |was |be |go |goes |come |comes |get |gets |stay |arrive |arrives )?(?:not |isn't |never )(?:near|close|next|beside|closer)${LINK}(?: from)? (.+)|(.+?) (?:is |are |go |goes |get )?(?:far|far away|away)(?: (?:from|of|to))? (.+)`,
    ),
    ([all = '', a, b, c, d], known) =>
      two([all, a || c || '', b || d || ''], known, (x, y) => `${x} is not near ${y}`),
  ),
  by(
    re(
      `(.+?) (?:is |are |was |be |go |goes |come |comes |get |gets |stay |arrive |arrives |very )*(?:near|nearly|nearby|close|closer|next|beside|around|by|almost)${LINK}(?: from)? (.+)`,
    ),
    (found, known) => two(found, known, (a, b) => `${a} is near ${b}`),
  ),
  by(
    re(`(.+?) (?:is |are |has |have |was |been |be |and |just )*${MEETS}${LINK} ${THE}(.+)`),
    (found, known) => two(found, known, (a, b) => `${a} touches ${b}`),
  ),
  by(
    re(
      `(.+?) (?:is |are |was |stay )?(?:in|on|at|inside|upon|above|over|with|and|\\+|&|on top|in front)${LINK} ${THE}(.+?)(?: (?:are |is |do |make )*(?:touch|touching|touches|collide|collision|meet|together|crash|hit|contact|same place|bump|kiss)(?: each other| together)?)?`,
    ),
    (found, known) => two(found, known, (a, b) => `${a} touches ${b}`),
  ),
  by(
    re(
      `(?:contact|collision|touch|hit|crash|meeting)(?: (?:between|of|with|from))? (.+?)(?: (?:and|with|to))? ${THE}(.+)`,
    ),
    (found, known) => two(found, known, (a, b) => `${a} touches ${b}`),
  ),
  by(re(`${MEETS}${LINK} (.+)`), ([, b = ''], known) =>
    two(['', '', b], known, (x, y) => `${x} touches ${y}`),
  ),
  by(re(`(.+?) (.+)`), ([all = ''], known) => {
    // "bat crab": somebody meets somebody.
    const words = all.split(' ').filter((each) => !/^(?:the|a|an)$/i.test(each))
    return words.length === 2
      ? two(['', words[0] ?? '', words[1] ?? ''], known, (a, b) => `${a} touches ${b}`)
      : null
  }),

  // Out, still, gone
  by(
    re(
      `(.+?) (?:is |are |be |has |have |was )?(?:(?:go|goes|gone|went|going|leave|leaves|left|fall|falls|fell|get|gets|got|run|runs|exit|exits|escape|escapes|pass|passes|walk|walks|move|moves|disappear|disappears) )?(?:out|off|outside|away|exit|exits|leave|leaves|left|escape|escapes|not in|not on|not inside|past|beyond|not see|not visible)(?: (?:of|from|to|in|the))*(?: ${SCREEN})?`,
    ),
    ([, name = ''], known) => {
      const found = who(name, known)
      return isPicture(found, known) ? `${found} leaves the screen` : null
    },
  ),
  by(
    re(
      `(.+?) (?:is |are |be |has |have )?(?:not (?:move|moving|moves|moved|walk|walking|go|run|running)|stop|stops|stopped|stopping|stay|stays|staying|still|stand|stands|standing|quiet|calm|immobile|frozen|wait|waits|waiting)(?: (?:to |of )?(?:move|moving|walk|walking|still|there|here|run|running))?`,
    ),
    ([, name = ''], known) => {
      const found = who(name, known)
      return isPicture(found, known) ? `${found} is not moving` : null
    },
  ),
  by(
    re(`(.+?) (?:is |are |be )?(?:move|moves|moving|walk|walks|walking|run|running|go|goes)`),
    ([, name = ''], known) => {
      const found = who(name, known)
      return isPicture(found, known) ? `${found} is moving` : null
    },
  ),
  by(
    re(
      `(?:(?:there|it|i|we|you|they|player|${THE}player|crab) )?(?:(?:is|are|has|have|had|be|got|get) )*(?:not|no|none|zero|0|without|never|nothing|any|haven't|hasn't|out of)(?: (?:have|has|got|more|any|a|other|one|of|the))* (.+?)(?: (?:left|more|any more|anymore|rest|stay|here|now|remaining|again|in ${THE}?${SCREEN}|on ${THE}?${SCREEN}))*`,
    ),
    ([, name = ''], known) => noneOf(name, known),
  ),
  by(
    re(
      `(?:all|every|each|all of)(?: the| of the| my)? (.+?) (?:(?:is|are|be|has|have|was|were|been|get|got|has been|i|crab) )*(?:${NONE}|catch|caught|take|eat|ate|collect|touched|got)`,
    ),
    ([, name = ''], known) => noneOf(name, known),
  ),
  by(re(`(.+?) (?:(?:is|are|be|has|have|was|were|been|all) )*${NONE}`), ([, name = ''], known) =>
    /^(?:time|the time|timer|the timer|clock|talk|talking)$/i.test(name) ? 'time is up' : noneOf(name, known),
  ),

  // Numbers
  by(
    re(
      `(?:i |we |you |player |${THE}player )?(?:have|has|had|got|get|gets|win|wins|won|make|made|reach|reaches|arrive to|arrive at|collect|collected|score|do|with|at|obtain|earn|take)?(?: (?:a|the|already|now|more than|total of))* ?(\\d+)(?: (?:of|more))? (.+?)(?: (?:now|total|already))?`,
    ),
    ([all = '', n, name = ''], known) => {
      const value = what(name, known)
      if (!value) return null
      return `${value} is ${/more than/i.test(all) ? 'more than' : 'at least'} ${n}`
    },
  ),
  by(
    re(
      `${THE}(?:number of |count of |total |total of )?(.+?) (?:(?:is|are|be|become|becomes|became|get|gets|got|go|goes|has|have|was|it) )*(?:equals?|same|exactly|=)(?: (?:to|at|with|as|than|of))* (-?\\d+)`,
    ),
    ([, name = '', n], known) => {
      const value = what(name, known)
      return value ? `${value} is ${n}` : null
    },
  ),
  by(
    re(
      `${THE}(?:number of |total |total of )?(.+?) (?:(?:is|are|be|become|becomes|became|get|gets|got|go|goes|has|have|was|it) )*(more|bigger|higher|greater|upper|above|over|superior|passed?|passes|exceeds?|less|smaller|lower|under|below|inferior|fewer|not more|minus)(?: (?:than|to|of|that|as|from))* (-?\\d+)`,
    ),
    ([, name = '', way = '', n], known) => {
      const value = what(name, known)
      return value
        ? `${value} is ${/less|small|low|under|below|infer|fewer|minus/i.test(way) ? 'below' : 'above'} ${n}`
        : null
    },
  ),
  by(
    re(
      `${THE}(?:number of |total |total of )?(.+?) (?:(?:is|are|be|has|have|was|it) )*(?:arrives?|arrived|comes?|came|gets?|got|goes|go|reach|reaches|reached|hits?|makes?|until|up|minimum|at least)(?: (?:to|at|in|on|until|up|of))* (-?\\d+)`,
    ),
    ([, name = '', n], known) => {
      const value = what(name, known)
      return value ? `${value} is ${n === '0' ? '' : 'at least '}${n}` : null
    },
  ),
  by(
    re(`${THE}(.+?) (?:(?:is|are|be|become|becomes|became|has|have|was|it|now|only) )*(-?\\d+)`),
    ([, name = '', n], known) => {
      const value = what(name, known)
      return value ? `${value} is ${n}` : null
    },
  ),

  // Time
  by(
    re(
      `(?:(?:every|each|all|per|in every|at every|once)(?: the)?|(?:repeat|again)(?: every| each)?) (\\d+(?:\\.\\d+)?)? ?(?:of )?(second|sec|minute|min)s?(?: (?:again|passes|pass|repeat|time))?`,
    ),
    ([, n, unit]) => `every ${n || 1} ${unit}s`,
  ),
  by(
    re(
      `(?:(?:after|in|wait|waiting|when|pass|passed|passes|since|at|${THE}time is)(?: (?:the|of|for|is|passed|pass|it))* )?(\\d+(?:\\.\\d+)?) ?(second|sec|minute|min)s?(?: (?:(?:is|are|have|has|of|the|time|game) )*(?:pass|passed|passes|later|after|go|goes|gone|over|finish|finished|ago|past|play|start|end|ended|up)?)?`,
    ),
    ([, n, unit]) => `after ${n} ${unit}s`,
  ),
  by(
    re(
      `${THE}(?:time|timer|clock|countdown) (?:(?:is|has|have|be|was) )*(?:finish|finished|finishes|end|ends|ended|over|out|up|stop|zero|0|gone|done|pass|passed|complete|empty|no more|run out)`,
    ),
    () => 'time is up',
  ),
  by(
    re(
      `(?:(?:in|at|on|from|for) )?(?:the )?(?:very )?(?:${START}|first time|open|play)(?: (?:of )?(?:the )?(?:game|scene|level|play))?|${THE}(?:game|scene|level|it|play|all|everything|i|we)? ?(?:\\d+ |just )?(?:(?:is|has|be|are|was|just) )*(?:start|starts|starting|started|begin|begins|beginning|began|begun|open|opens|opened|load|loads|loaded|play|playing)(?: (?:the )?(?:game|scene|level|play|playing|to play))?`,
    ),
    ([all = '']) => (/stop|door/i.test(all) ? null : 'the scene starts'),
  ),
  by(
    re(
      `(?:all|every|any|each|the whole|whole)(?: the)? ?(?:time|times|moment|moments|day|second always)|always|forever|for ever|non stop|every ?time|all always|constantly|permanently|continually`,
    ),
    () => 'always',
  ),

  // Yes and no
  by(
    re(`${THE}(\\p{L}+) (?:(?:is|are|be|get|gets|become|has|was|been) )*(not )?(?:(?:is|be) )?(\\p{L}+?)`),
    ([, about = '', not, state = ''], known) => known.statement(about, stateOf(state), not !== '') ?? null,
  ),
  by(
    re(`(not )?(\\p{L}+) ${THE}(\\p{L}+)`),
    ([, not, state = '', about = ''], known) => known.statement(about, stateOf(state), not !== '') ?? null,
  ),
]
const stateOf = (word: string): string =>
  ({
    opened: 'open',
    opens: 'open',
    opening: 'open',
    close: 'closed',
    closes: 'closed',
    closing: 'closed',
    shuts: 'shut',
  })[word.toLowerCase()] ?? word
const keyOf = (name: string): string =>
  name
    .replace(/\b(?:key|button|bar|letter|arrow|the|of|to)\b/gi, '')
    .replace(/spacebar/i, 'space')
    .replace(/\s+/g, ' ')
    .replace(/\bu\b/gi, 'you')
    .replace(/\b(is|are|does|do|did|has|have|was)nt\b/gi, '$1 not')
    .replace(/\b(?:cant|wont)\b/gi, 'does not')
    .trim()
function noneOf(name: string, known: Learnt): string | null {
  if (/^(?:time|more time|the time)$/i.test(name.trim())) return 'time is up'
  const value = what(name, known)
  if (value) return `${value} is 0`
  const found = who(name.replace(/^(?:i|the last|last) /i, ''), known)
  return isPicture(found, known) ? `there is no ${found} left` : null
}

const NEW =
  '(?:one|1|two|2|three|3|some|many|much|lots?(?: of)?|a lot of|a lots of|a|an|more|another|other|new|extra|again|few|plenty of|different|next|additional)'
const OUT =
  '(?:dead|die|dies|died|dying|kill|killed|gone|delete|deleted|erase|erased|remove|removed|destroy|destroyed|disappear|disappears|disappeared|vanish|out|go away|goes away|go out|leave|bye|bye bye|finish|finished|eaten|not exist|not more|no more|be gone|lost|away|to disappear|get out|quit|exit)'
const AMOUNT = '(?:(\\d+|one|a|an|some|the|my|extra|more|other|another) )*'
const DO: readonly Rewrite[] = [
  // Points and lives
  by(
    re(
      `(?:(?:i|we|you|player|${THE}player|he|she) )?(?:(?:have|has|will) )?(?:minus|less|rest|substract|subtract|lose|loose|loses|lost|take|takes|take away|take off|takes off|remove|quit|decrease|reduce|discount|down|drop|cut|sub|-)(?: (?:me|from me|to me|him|away|off|out|by))? ?${AMOUNT}(.+?)(?: (?:less|down|minus|away|off|from me|to me|out))?(?: (?:from|of|to|in|by) .+)?`,
    ),
    ([all = '', , name = ''], known) => change(all, name, known, 'take'),
  ),
  by(
    re(
      `(?:(?:i|we|you|player|${THE}player|he|she) )?(?:(?:have|has|will) )?(?:plus|add|adds|give|gives|get|gets|got|win|wins|won|gain|gains|more|put|increase|obtain|earn|receive|sum|make|up|have|want|collect|raise|one|\\+)?(?: (?:to )?(?:me|him|you|player|the player|by|up))? ?${AMOUNT}(.+?)(?: (?:more|up|plus|extra|bonus|again|for me|to me|higher|bigger|please))?(?: (?:to|in|on|at|for|by) .+)?`,
    ),
    ([all = '', , name = ''], known) =>
      /\bless\b|\bminus\b|\bdown\b|-/i.test(all)
        ? change(all, name, known, 'take')
        : change(all, name, known, 'add'),
  ),
  by(
    re(
      `${THE}(.+?) (?:(?:is|go|goes|get|gets|make|must|be|become|it) )*(up|plus|\\+|more|increase|increases|grow|grows|higher|bigger|rise|rises|add|down|less|minus|-|decrease|decreases|lower|smaller|drop|drops|lose|fewer)(?: (?:by|of|for|to|with))? ?(\\d+|one)?(?: (?:point|points|more|less))?`,
    ),
    ([, name = '', way = '', n], known) => {
      const value = what(name, known)
      if (!value) return null
      const count = !n || n === 'one' ? 1 : n
      return /^(?:down|less|minus|-|decr|lower|smaller|drop|lose|fewer)/i.test(way)
        ? `take ${count} from ${value}`
        : `add ${count} to ${value}`
    },
  ),
  by(
    re(
      `${THE}(.+?) (?:(?:is|are|go|goes|become|becomes|be|come|comes|put|now|equal|equals|change|changes|return|returns|back|=) )*(?:(?:to|at|in|with) )?(-?\\d+|zero)(?: again)?|(?:put|set|make|change|leave|return) ${THE}(.+?)(?: (?:to|at|in|on|with|back to|be|equal|=))* (-?\\d+|zero)`,
    ),
    ([, a, n, b, m], known) => {
      const value = what((a || b || '').replace(/^(?:put|set|make|change|leave|return) /i, ''), known)
      return value ? `set ${value} to ${(n || m || '').replace(/zero/i, '0')}` : null
    },
  ),
  by(re(`(?:(\\d+) )(?:to|in|for|at) ${THE}(.+)`), ([, n, name = ''], known) => {
    const value = what(name, known)
    return value ? `set ${value} to ${n}` : null
  }),

  by(
    re(`(?:(?:change|set|put|make|give) )?${THE}(.+?) (?:by|with|of|for)? ?(plus|minus|\\+|-) ?(\\d+)`),
    ([, name = '', way = '', n], known) => {
      const value = what(name, known)
      if (!value || / to$/i.test(name)) return null
      return /^(?:minus|-)/i.test(way) ? `take ${n} from ${value}` : `add ${n} to ${value}`
    },
  ),

  // The end, and again
  by(
    re(
      `(?:.+[, ]+)?(?:(win|won)|(lose|lost|die|dead))(?:s|es)?[, ]+(?:and |so |then |the )*(?:end|finish|stop|game over)(?:s|es)?(?: (?:of )?(?:the |this )?(?:game|play))?|(?:end|finish|stop) (?:the )?(?:game|play)[, ]+(?:and |with |because |when |as )*(?:i |you |we |is |the |a )*(?:(win|won|winner|winning|victory)|(lose|lost|loser|losing))`,
    ),
    ([, a, , b]) => (a || b ? 'win the game' : 'lose the game'),
  ),
  by(
    re(
      `(?:(?:i|we|you|${THE}player|he|she|crab|game|the game) )?(?:(?:am|is|are|be|have|has|will|make|do|get|got|it|the|a|become) )*(?:win|wins|won|winning|winner|victory|victorious|champion|you win)(?: ${THE}?(?:game|the game|match|play|it))?`,
    ),
    () => 'win the game',
  ),
  by(
    re(
      `(?:(?:i|we|you|${THE}player|he|she|crab|game|the game) )?(?:(?:am|is|are|be|have|has|will|make|do|get|got|it|the|a|become) )*(?:lose|loose|loses|lost|losing|loser|defeat|defeated|fail|failed|game over|gameover)(?: ${THE}?(?:game|the game|match|play|it))?`,
    ),
    () => 'lose the game',
  ),
  by(
    re(
      `(?:(?:make|do|put) )?(?:${THE}game )?(?:(?:is|has|be|must) )*(?:end|ends|ended|finish|finishes|finished|stop|close|terminate|over|quit|the end)(?: (?:of )?(?:the |this )?(?:game|play|all|everything))?`,
    ),
    ([all = '']) => (/^(?:stop|close|over)$/i.test(all) ? null : 'end the game'),
  ),
  by(
    re(
      `(?:(?:go|come|return|put|bring|take|move|change|pass|jump|enter|open|start|play|continue|show|load|get|walk|advance)(?:s|es)? )?(?:(?:to|in|into|at|on|me|us|crab|i|player) )*(?:the )?next(?: (?:scene|level|screen|stage|room|part|place|one))?|(?:scene|level) next`,
    ),
    () => 'go to the next scene',
  ),
  by(
    re(
      `(?:(?:i|we|player|crab|you) )?(?:(?:go|goes|going|come|return|change|pass|jump|enter|open|start|begin|play|show|load|move|take|bring|travel|switch|put|see|get|walk|continue)(?:s)? )*(?:(?:to|in|into|at|on|for|me|us|inside|with|by) )*(?:the )?(?:(first|second|third) )?(?:scene|level|screen|stage|room|part)(?: (?:number|no|nr|n|num))? ?(\\d+)?`,
    ),
    ([, ordinal = '', n], known) => {
      const number = n || ORDINAL[ordinal.toLowerCase()]
      return number
        ? known.scene.endsWith(` ${number}`)
          ? 'restart this scene'
          : `go to scene ${number}`
        : null
    },
  ),
  by(
    re(
      `(?:(?:i|we|you|let's|want|try|do|start|starts|begin|begins|play|go|make|put|all|everything|the game|game|it|scene|the scene|level|come|return|to|a|new|one more time|repeat|restart|reset|from|the|this|back|at) )*(?:again|new game|repeat|restart|reset|retry|one more time|from zero|from the (?:start|beginning|begin)|from beginning|from start|from the first|re-?start|over again)(?: (?:the |this )?(?:game|scene|level|play|everything|all|again))?`,
    ),
    ([all = '']) => (/game|everything|all\b|zero/i.test(all) ? 'restart the game' : 'restart this scene'),
  ),

  // Sound and music
  by(
    re(
      `(?:(?:stop|no|cut|off|finish|end|quit|close|kill|shut|shut up|without|pause|silence|remove|delete|turn off|switch off|not|put off|not play|stops|mute)(?: (?:play|playing|to play|more|all))? )${THE}(?:background |theme |game )?(?:music|song|melody|theme|sound)|${THE}(?:music|song|melody|theme) (?:(?:is|be|must|go|to|turn|get) )*(?:stop|stops|stopped|off|finish|finished|end|ends|quiet now|silent|over|out|no|pause|away)`,
    ),
    () => 'stop the music',
  ),
  by(
    re(
      `(?:(?:do|put|puts|start|begin|play|plays|make|launch|turn on|switch on|hear|listen|listen to|activate|have|sound|give|give me|want|i want|open|use|more|some|sing|with|on)(?: (?:on|to|a|the|some|me|play))* )?${THE}(?:background |good |nice |happy |fun )*(?:music|song|melody|tune|theme)(?: (?:(?:is|must|to|go|the) )*(?:on|start|starts|play|plays|playing|begin|begins|sound|sounds|theme|please|music|go))?`,
    ),
    ([all = '']) => (/sound/i.test(all) && !/music|song|melody|tune/i.test(all) ? null : 'play the music'),
  ),
  by(
    re(
      `(?:(?:do|put|play|plays|make|makes|start|launch|hear|listen|use|sound|reproduce|emit|give|activate|it|i want|have)(?: (?:on|to|of|with|out))* )?${THE}(?:(?:sound|noise)(?: (?:of|is|called|named|the|like))* )?(.+?)(?: (?:sound|noise|sounds|play|plays|playing|please|now))*`,
    ),
    ([all = '', name = ''], known) => {
      if (/^(?:sound|noise|sounds|loud noise|some sound|some noise)$/i.test(name)) return 'play a sound'
      return known.sound(name) && !known.thing(name) && !/^(?:stop|no)\b/i.test(all)
        ? `play sound ${name}`
        : null
    },
  ),

  // Somebody does something to somebody
  by(
    re(
      `(.+?) (?:(?:go|goes|going|run|runs|running|walk|walks|move|moves|come|comes|is|are|start|starts|to|try|tries|want|wants|begin|must|always|fly|flies) )*(?:behind|after|follow|follows|following|chase|chases|chasing|hunt|hunts|hunting|catch|catches|catching|get|gets|attack|attacks|towards?|persecute|pursue|pursues|search|searches|look for|run to|eat|eats|kill|kills|go to|with)(?: (?:to|the|of|for|after|behind|at))* (.+?)(?: (?:always|everywhere|now|all the time))?`,
    ),
    (found, known) => two(found, known, (a, b) => `${a} follows ${b}`),
  ),
  by(
    re(
      `(.+?) (?:(?:go|goes|run|runs|walk|walks|move|moves|is|are|to|fly) )*(?:escape|escapes|flee|flees|run|runs|away|afraid|scared)(?: (?:away|from|of|to))* (.+)`,
    ),
    (found, known) => two(found, known, (a, b) => `${a} runs away from ${b}`),
  ),
  by(
    re(
      `(.+?) (?:(?:go|goes|is|are|be|to|jump|jumps|teleport|teleports|appear|appears|stay) )*(?:at|on|in|to|near|over|where|to the place of|next to|on top of|at the place of) (.+?)(?: is)?|(?:put|move|send|place|bring|take|teleport) (.+?) (?:at|on|in|to|near|over|where|with|next to|on top of|to the place of) (.+?)(?: is)?`,
    ),
    ([all = '', a, b, c, d], known) =>
      two([all, a || c || '', b || d || ''], known, (x, y) => `move ${x} to ${y}`),
  ),

  // How somebody is
  by(
    re(
      `(?:(?:make|do|put|turn|get|let|become|set|have|i want|change|grow|give) )?${THE}(?:(?:be|more|to|a|to be) )?(big|bigger|huge|giant|large|small|smaller|little|tiny|fast|faster|quick|quicker|slow|slower) ${THE}(.+)|(?:(?:make|do|put|turn|get|let|set|have|change|grow|give) )?(.+?) (?:(?:is|be|get|gets|go|goes|become|becomes|must|to|more|turn|grow|grows|run|runs|walk|walks|move|moves|fly|now|it|so|too) )*(big|bigger|huge|giant|large|small|smaller|little|tiny|fast|faster|quick|quicker|slow|slower|quickly|slowly|grow|grows|shrink|shrinks)`,
    ),
    ([, adjA, nameA, nameB, adjB], known) => {
      const found = who(nameA || nameB || '', known)
      const adjective = (adjA || adjB || '').toLowerCase()
      const how = /^grow/.test(adjective)
        ? 'bigger'
        : /^shrink/.test(adjective)
          ? 'smaller'
          : (COMPARED[adjective] ?? adjective)
      return isPicture(found, known)
        ? `make ${found} ${/er$/.test(how) ? how.replace('quicker', 'faster') : how}`
        : null
    },
  ),
  by(re(`(?:grow|grows|enlarge|increase) (.+)`), ([, name = ''], known) =>
    one(name, known, (found) => `make ${found} bigger`),
  ),
  by(re(`(?:shrink|reduce|decrease) (.+)`), ([, name = ''], known) =>
    one(name, known, (found) => `make ${found} smaller`),
  ),
  by(
    re(
      `(?:(?:make|do|put|let) )?(.+?) (?:(?:is|be|get|gets|go|goes|become|becomes|must|to|turn|do|does|not) )*(invisible|hidden|hide|hides|not visible|not see|not show|not seen|visible|appear|appears|appeared|seen|show|shows|see|come|comes|come here|here)`,
    ),
    ([all = '', name = '', way = ''], known) =>
      one(
        name,
        known,
        (found) =>
          `${/invis|hid|not/i.test(`${way} ${/\bnot\b/i.test(all) ? 'not' : ''}`) ? 'hide' : 'show'} ${found}`,
      ),
  ),
  by(re(`(?:not show|not see|not visible|hide|hidden|cover|no see|occult) (.+)`), ([, name = ''], known) =>
    one(name, known, (found) => `hide ${found}`),
  ),
  by(
    re(
      `(?:show|see|appear|appears|visible|let see|make visible|reveal|display|i see|let me see) (?:me )?(.+)`,
    ),
    ([, name = ''], known) => one(name, known, (found) => `show ${found}`),
  ),
  by(
    re(
      `(?:(?:make|do|let) )?(.+?) (?:(?:is|be|get|gets|go|goes|become|becomes|must|to|it|do|has|now|makes?) )*(?:boom|bang|explode|explodes|explosion|kaboom|pow|blow up|blows up|burst)`,
    ),
    ([, name = ''], known) => one(name, known, (found) => `explode ${found}`),
  ),
  by(
    re(`(?:explode|explosion|boom|bang|blow up|burst|make explode)(?: (?:of|on|at|in|for))? (.+)`),
    ([, name = ''], known) => one(name, known, (found) => `explode ${found}`),
  ),
  by(
    re(
      `(?:(?:make|do|let) )?(.+?) (?:(?:is|be|get|gets|go|goes|become|becomes|must|to|has|have|do|now) )*${OUT}(?: (?:now|from ${THE}?${SCREEN}|of ${THE}?${SCREEN}))?`,
    ),
    ([, name = ''], known) => one(name, known, (found) => `remove ${found}`),
  ),
  by(
    re(
      `(?:kill|kills|delete|erase|remove|removes|destroy|destroys|disappear|vanish|eliminate|take away|take off|take out|throw away|take|quit|eat|eats|clear|clean|get rid of|no|no more|not more|bye|bye bye|die|lose|go away|get out|finish|collect|catch)(?: (?:with|of|to|all|all the|away))? (.+?)(?: (?:away|off|out|from ${THE}?${SCREEN}|of ${THE}?${SCREEN}))?`,
    ),
    ([, name = ''], known) => one(name, known, (found) => `remove ${found}`),
  ),
  by(
    re(
      `(?:(?:make|do|let) )?(.+?) (?:(?:is|be|go|goes|must|to|do|does) )*(?:stop|stops|stopped|stay|stays|stand|stands|freeze|freezes|not move|not moving|not walk|not go|wait|waits|still|quiet|halt|frozen)(?: (?:to |of )?(?:move|moving|walk|walking|there|here|still|run|running|now))?`,
    ),
    ([, name = ''], known) => one(name, known, (found) => `stop ${found}`),
  ),
  by(
    re(
      `(?:stop|not move|freeze|hold|block|pause|stay|halt|brake)(?: (?:to|of|the|move|moving|movement|walk|walking))* (.+?)(?: (?:move|moving|to move|movement|walk|there|here|now))?`,
    ),
    ([, name = ''], known) => one(name, known, (found) => `stop ${found}`),
  ),
  by(
    re(
      `(?:(?:make|do|let) )?(.+?) (?:(?:go|goes|come|comes|return|returns|send|be|is|must|move|moves|to|walk|jump|run|put|again|turn|start) )*(?:back|home|return|returns|(?:(?:to|in|at|on|from) )?${THE}?${START}|to (?:the )?(?:origin|initial|old|original)(?: (?:place|position|point))?)(?: (?:to|in|at|home|again|where|place|position|the|start|beginning|it|he|she|was|were|started|before|first|begin|of|game)\\b ?)*`,
    ),
    ([, name = ''], known) => one(name, known, (found) => `send ${found} back to the start`),
  ),
  by(
    re(
      `(?:return|back|send|bring|put|come|go|take|move|reset|restart)(?: (?:back|home))? (.+?)(?: (?:back|home|again|(?:to|in|at|on) .*(?:start|begin|beginning|home|first|place|origin|initial).*))?`,
    ),
    ([all = '', name = ''], known) =>
      /back|home|return|reset|restart|start|begin|first|initial|origin|again/i.test(all)
        ? one(name, known, (found) => `send ${found} back to the start`)
        : null,
  ),
  by(
    re(
      `(?:(?:make|do|let) )?(.+?) (?:(?:go|goes|is|to|must|do|does|big|can|high|make|makes|a) )*(?:jump|jumps|jumping|hop|hops)(?: (?:up|high|higher|now|again|in the air|to the sky|a|big|one|time))*|(?:jump|hop)(?: (?:the|of|up|high))*(?: (.+))?`,
    ),
    ([, name = '', other], known) => one(name || other || 'i', known, (found) => `make ${found} jump`),
  ),
  by(
    re(
      `(?:(?:make|do|let|put) )?(.+?) (?:(?:go|goes|is|to|must|do|does|make|makes|start|starts|a) )*(?:turn|turns|turning|spin|spins|spinning|rotate|rotates|rotating|twist|roll|rolls)(?: (?:around|round|and round|in circle|in circles|circle|a|now|itself|he|on|around itself|always))*|(?:turn|spin|rotate|twist|roll)(?: (?:the|around|round))* (.+?)(?: (?:around|round|in circle|in circles|a|bit|little))*`,
    ),
    ([, name = '', other], known) => one(name || other || '', known, (found) => `make ${found} spin`),
  ),
  by(
    re(
      `(?:(?:make|do|let|move|push|send|walk) )?(.+?) (?:(?:go|goes|going|move|moves|walk|walks|run|runs|step|is|must|to|the|in|at|on|into|direction|fly|fall|falls|drop|drops|slide|climb|climbs) )*(left|right|up|down|top|bottom)(?: (?:side|direction|a bit|a little|please|now|of the screen))?|(?:go|move|walk|run|step|push)(?: (?:to|the|in|at|on))* (left|right|up|down)(?: (.+))?`,
    ),
    ([, a, wayA, wayB, b], known) =>
      one(
        a || b || 'i',
        known,
        (found) => `move ${found} ${(wayA || wayB || '').replace(/top/i, 'up').replace(/bottom/i, 'down')}`,
      ),
  ),
  by(
    re(
      `(?:(?:make|put|let|change|turn) )?(.+?) (?:(?:go|goes|is|be|to|must|get|gets|do|look|looks|like|now|become|becomes|in|a|fall|falls|change|changes|picture|with|on|show) )*(\\p{L}+)`,
    ),
    ([, name = '', state = ''], known) => {
      const found = known.thing(who(name, known) ?? '')
      if (!found) return null
      const bare = state.toLowerCase().replace(/^a(?=sleep)/, '')
      const look = found.looks.find((each) => {
        const own = each.name.toLowerCase()
        return own === bare || own === `${bare}ing` || own.replace(/ing$/, '') === bare.replace(/s$|y$/, '')
      })
      return look ? `make ${found.name} ${look.name}` : null
    },
  ),
  by(re(`(?:sleep|sleeps) (.+)`), ([, name = ''], known) => {
    const found = known.thing(who(name, known) ?? '')
    const look = found?.looks.find((each) => /^sleep/i.test(each.name))
    return look ? `make ${found?.name} ${look.name}` : null
  }),

  // New ones
  by(
    re(
      `(?:(?:put|puts|make|makes|create|creates|appear|appears|add|adds|give|gives|bring|come|comes|want|have|spawn|generate|do|i want|there is|there are|need|show|get|place|drop|insert|let)(?: (?:me|to me|us|in|up|here|to appear|it))* )?(?:${NEW} )+(.+?)(?: (?:more|here|again|appear|appears|come|comes|please|now|every where|everywhere|on ${THE}?${SCREEN}|in ${THE}?${SCREEN}|extra|to appear|is coming|fall|falls|new))*`,
    ),
    ([, name = ''], known) => one(name, known, (found) => `create a ${found}`),
  ),
  by(
    re(
      `(?:create|make|add|spawn|generate|new|produce|appear|build|put) ${THE}(.+?)(?: (?:new|more|here|again|every where|everywhere|on ${THE}?${SCREEN}|in ${THE}?${SCREEN}))*`,
    ),
    ([, name = ''], known) => one(name, known, (found) => `create a ${found}`),
  ),

  // Yes and no
  by(
    re(`${THE}(\\p{L}+) (?:(?:is|are|be|get|gets|become|must|go|to) )*(not )?(\\p{L}+?)(?: (?:now|itself))?`),
    ([, about = '', not, state = ''], known) => {
      const found = known.statement(about, stateOf(state), not !== '')
      return found ? `mark that ${found}` : null
    },
  ),
  by(
    re(`(?:make |do |put |let )?(not )?(\\p{L}+) ${THE}(\\p{L}+)`),
    ([, not, state = '', about = ''], known) => {
      const found = known.statement(about, stateOf(state), not !== '')
      return found ? `mark that ${found}` : null
    },
  ),
]
const one = (name: string, known: Learnt, say: (name: string) => string): string | null => {
  const found = who(name, known)
  return isPicture(found, known) ? say(found) : null
}
function change(all: string, name: string, known: Learnt, how: 'add' | 'take'): string | null {
  const value = what(name, known)
  if (!value || /\b(?:zero|0)\b/i.test(all)) return null
  const [count = '1'] = /\d+/.exec(all) ?? []
  return how === 'add' ? `add ${count} to ${value}` : `take ${count} from ${value}`
}

/** What somebody says: "say to player hello", "crab tell hello", "put in the screen good job". */
const SPOKEN: readonly Rewrite[] = [
  by(
    re(
      `(.+?) (?:(?:must|to|will|is|should) )*(?:say|says|said|saying|tell|tells|told|speak|speaks|talk|talks|shout|shouts|scream|screams)(?: (?:to )?(?:me|us|you|him|her|them|(?:the |a )?(?:player|user|people|everybody|everyone)))?(?: that)? (.+)`,
    ),
    ([, name = '', words = ''], known) => one(name, known, (found) => `${found} says ${words}`),
  ),
  by(
    re(
      `(?:say|says|tell|speak|talk|shout)(?: (?:to )?(?:me|us|you|him|her|them|(?:the |a )?(?:player|user|people|everybody|everyone)))?(?: that)? (.+)`,
    ),
    ([, words = '']) => `say ${words}`,
  ),
  by(
    re(
      `(?:write|writes|print|display|put|show|make|appear|message|text)(?: (?:the |a )?(?:text|message|words?|sentence|phrase))?(?: (?:that|say|says|saying|of|with|to me|me|to))* (.+?)(?: (?:in|on|at|to) ${THE}(?:screen|message|text|scene|top|middle|player|window))?`,
    ),
    ([, words = '']) => `write ${words}`,
  ),
]

/** The same in plainer words, the likeliest first. */
export function plainer(typed: string, known: Learnt): string[] {
  // Say on the screen words "Be careful": what is between the marks is what is said.
  const marked = /^(?:say|write|print|show|put|display)\b.*?["“](.+?)["”]/i.exec(typed.trim())
  if (known.side === 'do' && marked && /\b(?:screen|words?|text|message)\b/i.test(typed))
    return [`write ${marked[1]}`]
  const text = smooth(typed, known)
  const out = new Set<string>()
  if (known.side === 'do' && SPEAKS.test(text)) {
    for (const each of SPOKEN) {
      const found = each(text, known)
      if (found) return [found]
    }
    return []
  }
  for (const each of known.side === 'when' ? WHEN : DO) {
    const found = each(text, known)
    if (found) out.add(found)
  }
  if (out.size === 0 && text.toLowerCase() !== typed.trim().toLowerCase()) out.add(text)
  // A number that would get lost was meant: "jump 24 high".
  const numbers = text.match(/\d+/g) ?? []
  return [...out].filter((each) => /^restart/.test(each) || numbers.every((n) => each.includes(n)))
}
