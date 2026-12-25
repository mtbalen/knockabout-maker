// A wrong answer is bad, but one that says the opposite is worst: "the player has been beaten" is not "won". What says the
// opposite of the words that were typed is never taken as the answer.
import type { Option } from './phrases.ts'

/** Two sides of one thing: the words that somebody types for it, and how the Rulebook then says it. */
interface Pole {
  typed: RegExp
  says: RegExp
}
const POLES: readonly (readonly [Pole, Pole])[] = [
  [
    { typed: /\b(?:wins?|won|winner|winning|victory|champion)\b/, says: /^end the game: won/ },
    {
      typed:
        /\b(?:loses?|lost|losing|looser|loser|fails?|failed|dies|dead|game ?over|(?:been|is|was|gets?|got) (?:beaten|defeated|killed))\b/,
      says: /^end the game: lost/,
    },
  ],
  [
    { typed: /\b(?:shows?|appears?|visible|reveal|unhide)\b/, says: /^show / },
    {
      typed: /\b(?:hides?|disappears?|invisible|vanish(?:es)?|unseen|not (?:be )?(?:seen|visible))\b/,
      says: /^hide /,
    },
  ],
  [
    { typed: /\b(?:fast|faster|quick|quicker|speeds? up)\b/, says: /\bfaster\b/ },
    { typed: /\b(?:slow|slower|slows? down)\b/, says: /\bslower\b/ },
  ],
  [
    { typed: /\b(?:big|bigger|grows?|larger|huge)\b/, says: /\bsize by \d/ },
    { typed: /\b(?:small|smaller|shrinks?|tiny)\b/, says: /\bsize by -/ },
  ],
  [
    { typed: /\b(?:more than|above|greater than|higher than)\b/, says: /\bis above\b/ },
    { typed: /\b(?:less than|below|fewer than|lower than|under)\b/, says: /\bis below\b/ },
  ],
  [
    { typed: /\b(?:open|opens|opened)\b/, says: /\b(?:is )?open$/ },
    { typed: /\b(?:close|closes|closed|shut|shuts)\b/, says: /\bnot open$/ },
  ],
  [
    { typed: /\bleft\b/, says: /\b(?:direction left|by -\d+, 0|^Left is)\b/ },
    { typed: /\bright\b/, says: /\b(?:direction right|by \d+, 0|^Right is)\b/ },
  ],
  [
    { typed: /\bup(?:wards?)?\b/, says: /\b(?:direction up|by 0, -\d+|^Up is)\b/ },
    { typed: /\bdown(?:wards?)?\b/, says: /\b(?:direction down|by 0, \d+|^Down is)\b/ },
  ],
  [
    { typed: /\b(?:start|play|put on|turn on|switch on)\b.*\b(?:music|song|tune)\b/, says: /^play music/ },
    {
      typed:
        /\b(?:stop|end|silence|mute|turn off|switch off)\b.*\b(?:music|song|tune)\b|\b(?:music|song|tune) (?:off|stops)\b/,
      says: /^stop the music/,
    },
  ],
]
/** What somebody says or reads is their own. */
const QUOTED = /^(?:make .* read |.* says )“/
const NOT =
  /\b(?:not|never|isn['’]?t|aren['’]?t|doesn['’]?t|don['’]?t|hasn['’]?t|haven['’]?t|won['’]?t|can['’]?t|cannot)\b/i
/** Said with a "not", it is also said by these: "Lives is not above 0" is "Lives is 0". */
const DENIES = /\b(?:no|not|0|left|stops?|below|outside|hide|remove|again|at least|at most|lost)\b/i

/** "Not all gone yet" and "not still": what is denied is itself a "no". */
const TWICE =
  /\b(?:not|n['’]?t) (?:all |yet |quite |completely )*(?:still|finish(?:ed)?|gone|empty|zero|stopped|dead|over)\b/
const STOPS = /\b(?:stops?|quits?|no longer)\b/
const NOT_REACHED = /(?:\bnot|n['’]?t) (?:yet |even |quite )?(?:got|get|gets|reach|reached)\b/
const NONE = /^there (?:is|are) no |\bnot moving$|\bis 0$/

/** Does it say the opposite of what was typed? */
export function isOpposite(typed: string, { text, chosen }: Option): boolean {
  if (QUOTED.test(text)) return false
  const words = typed.toLowerCase().replace(/["“].*/, '')
  // "Not open" says "open" as well, so it is only the opposite if it is not also what the typed words say.
  for (const [one, two] of POLES)
    for (const [mine, other] of [
      [one, two],
      [two, one],
    ] as const)
      if (
        mine.typed.test(words) &&
        !other.typed.test(words) &&
        other.says.test(text) &&
        !mine.says.test(text)
      )
        return !NOT.test(words)
  // "Knight wins" is not about how many Knights there are.
  const [, counted] = /^there (?:is|are) (?:no|an?) (.+?)(?: left)?$/.exec(text.toLowerCase()) ?? []
  if (counted && /\b(?:wins?|won)\b/.test(words) && words.includes(counted)) return true
  if (TWICE.test(words) && NONE.test(text)) return true
  if (STOPS.test(words) && /\bangle by |^move .+ to |^launch |\bto Chaser$/.test(text)) return true
  if (NOT_REACHED.test(words) && /\bis at least\b/.test(text)) return true
  // "The tree makes cakes" is no touch.
  if (/\b(?:makes?|creates?|goes? after)\b/.test(words) && /^\S.* touches /.test(text)) return true
  const isDenied = NOT.test(words) && !/\b(?:not|n['’]?t) (?:any ?more|stay|remain)/.test(words)
  return isDenied && chosen.kind === 'step' && !chosen.not && !DENIES.test(text)
}
