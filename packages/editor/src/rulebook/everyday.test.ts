// What people may type, in their own words, and what must be offered first. The phrases were written down before
// anyone looked at what the search found. They are guesses, not records of what children typed.
import {
  ACTION_BY_ID,
  CONDITION_BY_ID,
  explainRule,
  indexProject,
  type ProjectDoc,
  type Rule,
  type Thing,
} from '@knockabout/model'
import { describe, expect, it } from 'vitest'
import { newProject } from '../../../model/src/new-project.ts'
import { act, beach, rule, when } from '../../../model/src/testing.ts'
import { missingControls } from '../things/controls.ts'
import { absentIn, nobodyThere, tooSoon } from './overview.ts'
import {
  type Chosen,
  filterOrMend,
  firstGroups,
  NEW_VALUE,
  type Option,
  pickContext,
  searchPhrases,
  startFor,
  startWords,
  subjectPhrases,
  thingPhrases,
  whyNothing,
} from './phrases.ts'
import { describeStep, type Reading } from './sentence.ts'

const [, shape] = beach().things as [Thing, Thing]
const thing = (name: string, more: object = {}): Thing =>
  ({
    ...shape,
    id: `t_${name.toLowerCase()}`,
    name,
    plural: undefined,
    values: [],
    traits: [],
    ...more,
  }) as unknown as Thing
let turn = 0
const base = newProject('p_words', 'Words')
const [first] = base.scenes
const game = (more: Partial<ProjectDoc> = {}, sceneRules: Rule[] = []): ProjectDoc =>
  ({
    ...base,
    controls: missingControls(base, 1, () => (turn = (turn + 0.137) % 1)),
    things: [
      ...['Crab', 'Star', 'Wall', 'Key'].map((name) => thing(name)),
      thing('Message', { kind: 'text', text: 'Hi', looks: [] }),
    ],
    values: [
      { id: 'v_score', name: 'Score', type: 'number', start: 0 },
      { id: 'v_lives', name: 'Lives', type: 'number', start: 3 },
    ],
    scenes: [
      { ...first, rules: { items: sceneRules } },
      { ...first, id: 's_two', name: 'Scene 2' },
    ],
    ...more,
  }) as ProjectDoc
const reading = (project: ProjectDoc): Reading => ({
  project,
  index: indexProject(project),
  book: first?.id as string,
  ground: 'flat',
})
const none = rule('r_new', [], [])
const search = (
  side: 'when' | 'do',
  typed: string,
  of: Rule = none,
  more: Partial<ProjectDoc> = {},
): Option[] => searchPhrases(pickContext(reading(game(more, [of])), side, of), typed)
const best = (side: 'when' | 'do', typed: string, of?: Rule, more?: Partial<ProjectDoc>) =>
  search(side, typed, of, more)[0]?.text

const PHRASES = `
# when
crab touches star => Crab touches Star
crab hits star => Crab touches Star
crab gets star => Crab touches Star
crab collects star => Crab touches Star
crab eats star => Crab touches Star
crab bumps into wall => Crab touches Wall
crab touches the edge => Crab is at the scene's edge
crab hits the edge => Crab is at the scene's edge
crab touches wall => Crab touches Wall
crab picks up key => Crab touches Key
crab catches star => Crab touches Star
crab runs into wall => Crab touches Wall
star touches crab => Star touches Crab
when crab touches star => Crab touches Star
if crab touches star => Crab touches Star
crab and star touch => Crab touches Star
crab is touching star => Crab is touching Star
crab stops touching star => Crab stops touching Star
crab is on star => Crab is touching Star
crab is near star => Crab is within 100 of Star
crab is close to star => Crab is within 100 of Star
crab is far from star => Crab is within 100 of no Star
space => Action 1 is pressed
space is pressed => Action 1 is pressed
press space => Action 1 is pressed
space bar => Action 1 is pressed
when i press space => Action 1 is pressed
spacebar pressed => Action 1 is pressed
left arrow => Left is pressed
left arrow pressed => Left is pressed
press left => Left is pressed
right key => Right is pressed
up arrow is held => Up is held
hold right => Right is held
jump button => Action 1 is pressed
press a => Left is pressed
click => the pointer is pressed
mouse click => the pointer is pressed
click crab => the pointer presses Crab
crab is clicked => the pointer presses Crab
tap star => the pointer presses Star
mouse over crab => the pointer is over Crab
mouse is down => the pointer is held down
game starts => the scene starts
start of the game => the scene starts
the game begins => the scene starts
start => the scene starts
level starts => the scene starts
every second => every 1 second
every 5 seconds => every 5 seconds
after 3 seconds => time in this scene is at least 3
wait 2 seconds => time in this scene is at least 2
all the time => always
always => always
forever => always
time runs out => the timer … finishes
timer ends => the timer … finishes
all stars collected => there is no Star left
all stars are gone => there is no Star left
no stars left => there is no Star left
no more stars => there is no Star left
there are no stars => there is no Star left
score is 10 => Score is 10
score = 10 => Score is 10
score is more than 10 => Score is above 10
score > 10 => Score is above 10
score reaches 10 => Score is at least 10
score is less than 5 => Score is below 5
lives is 0 => Lives is 0
lives = 0 => Lives is 0
no lives left => Lives is 0
lives less than 1 => Lives is below 1
crab falls => Crab is outside the scene at the bottom
crab falls off => Crab is outside the scene at the bottom
crab falls in a hole => Crab is outside the scene at the bottom
crab is moving => Crab is moving
crab stops moving => Crab is not moving
crab is not moving => Crab is not moving
crab leaves the screen => Crab is not on screen
crab is off screen => Crab is not on screen
crab goes off the screen => Crab is not on screen
crab is outside => Crab is outside the scene
crab dies => there is no Crab left
crab is dead => there is no Crab left
random => with a 25% chance
sometimes => with a 25% chance
50% chance => with a 50% chance
crab appears => Crab appears
star is made => Star appears
crab looks left => Crab is facing left
crab is facing right => Crab is facing right

# do
remove star => remove Star
delete star => remove Star
destroy star => remove Star
kill crab => remove Crab
star disappears => remove Star
star vanishes => remove Star
make star disappear => remove Star
hide star => hide Star
show star => show Star
get rid of star => remove Star
crab dies => remove Crab
add 1 to score => add 1 to Score
add a point => add 1 to Score
score goes up => add 1 to Score
score up by 1 => add 1 to Score
score + 1 => add 1 to Score
give 10 points => add 10 to Score
increase score => add 1 to Score
take away 1 life => take 1 from Lives
lose a life => take 1 from Lives
lives - 1 => take 1 from Lives
lives goes down => take 1 from Lives
set score to 0 => set Score to 0
score = 0 => set Score to 0
reset score => set Score to 0
move crab right => move Crab by 8, 0
crab moves right => switch Crab to Top-down Mover
move crab left 10 => move Crab by -10, 0
crab goes up => switch Crab to Top-down Mover
crab goes to star => move Crab to Star
move crab to 100 50 => move Crab to 100, 50
crab follows star => switch Crab to Chaser
crab goes faster => change Crab's speed across by 10
make crab faster => change Crab's speed across by 10
stop crab => stop Crab
turn crab around => turn Crab to face Crab's direction + 180
crab turns left => turn Crab to face left
crab spins => change Crab's angle by 10
flip crab => set Crab's flipped left to right to yes
make crab bigger => change Crab's size by 10
make crab smaller => change Crab's size by -10
crab grows => change Crab's size by 10
crab shrinks => change Crab's size by -10
change crab size => change Crab's size by 10
say hello => Crab says “hello”
crab says hello => Crab says “hello”
crab says hi => Crab says “hi”
show text => make Message read …
write you win => end the game: won, saying “You win!”
play a sound => play sound …
play sound => play sound …
play music => play music …
stop music => stop the music
explode => burst spark at Crab
crab explodes => burst spark at Crab
shake the screen => shake the screen with strength 6 for 0.3 seconds
confetti => burst confetti at …
make a star => create Star at 100, 40
new star => create Star at 100, 40
spawn star => create Star at 100, 40
add another star => create Star at 100, 40
create star => create Star at 100, 40
shoot star => create Star at Crab
crab shoots star => create Star at Crab
throw star => launch Star in direction down at speed 300
game over => end the game: lost, saying “Game over”
you win => end the game: won, saying “You win!”
you lose => end the game: lost, saying “Game over”
end the game => end the game: neither won nor lost, saying “The end”
win => end the game: won, saying “You win!”
restart => restart this scene
start again => restart this scene
start over => restart this scene
try again => restart this scene
next level => go to the next scene
go to next level => go to the next scene
go to scene 2 => go to scene Scene 2
wait 2 seconds => start the timer Wait for 2 seconds
wait => start the timer … for 60 seconds
start a timer => start the timer … for 60 seconds
zoom in => zoom the camera to 150% over 0.4 seconds

`
const said = (side: string, list = PHRASES) =>
  (list.split(`# ${side}\n`)[1]?.split(/\n(?=\n|#)/)[0] ?? '')
    .split('\n')
    .filter(Boolean)
    .map((line) => line.split(' => ') as [string, string])

describe('everyday words', () => {
  it.each(said('when'))('when %s', (typed, wanted) => expect(best('when', typed)).toBe(wanted))
  it.each(said('do'))('do %s', (typed, wanted) => expect(best('do', typed)).toBe(wanted))
  it('what no rule can do, or not here, is said', () => {
    const why = (side: 'when' | 'do', typed: string) => {
      expect(search(side, typed), typed).toEqual([])
      return whyNothing(pickContext(reading(game()), side, none), typed)
    }
    expect(why('when', 'press enter')).toBe(
      'No control of this game uses Enter. You can give it to one in Project.',
    )
    for (const typed of ['crab lands', 'crab jumps', 'crab is on the ground'])
      expect(why('when', typed)).toBe('Crab can do that with the trait Platform Walker. Add it in Details.')
    for (const typed of ['make crab jump', 'crab jumps'])
      expect(why('do', typed)).toBe('Crab can do that with the trait Platform Walker. Add it in Details.')
    expect(why('do', 'pause the game')).toContain('cannot pause')
    expect(why('do', 'save the game')).toContain('cannot save')
    expect(why('do', 'change color')).toContain('cannot change a colour')
    expect(why('do', 'change picture')).toContain('second Look')
    expect(why('when', 'xyzzy')).toBeNull()
  })
  it('a name of the game comes before what its words may mean', () => {
    const more = { things: [thing('Space'), thing('Edge'), thing('Points')] }
    expect(best('when', 'space touches edge', none, more)).toBe('Space touches Edge')
    expect(best('do', 'remove points', none, more)).toBe('remove Points')
    expect(best('do', 'add points', none, more)).toMatch(/Points/)
  })
  it('numbers and capitals are kept as they were typed', () => {
    expect(best('when', 'with a 40% chance')).toBe('with a 40% chance')
    expect(best('do', 'go to Scene 2')).toBe('go to scene Scene 2')
    expect(best('do', 'go to 2')).toBe('go to scene Scene 2')
    expect(best('do', 'crab says Hello Bob')).toBe('Crab says “Hello Bob”')
  })
  it('the beginning of a whole phrase comes before one that still asks', () => {
    expect(best('do', 'move crab to')).toBe('move Crab to 100, 40')
    expect(best('do', 'move crab to …')).toBe('move Crab to …')
    expect(best('do', 'go to scene')).toBe('go to scene …')
  })
  it('a key says which it is', () => {
    expect(search('when', 'press space')[0]?.hint).toBe('Space or Z')
    expect(search('when', 'press left')[0]?.hint).toBeUndefined()
  })
  it('the rest of a phrase about a Thing that was chosen', () => {
    const about = (typed: string) =>
      searchPhrases(pickContext(reading(game()), 'when', none), typed, { who: { ref: 't_crab' } })[0]?.text
    expect(about('gets star')).toBe('Crab touches Star')
    expect(about('leaves the scene')).toBe('Crab is outside the scene')
  })
})

describe('the catalogue finds itself', () => {
  const walker = { traits: [{ id: 'q_1', type: 'platformWalker', settings: {} }] }
  const all = [
    ...[
      'topDownMover',
      'platformWalker',
      'projectile',
      'bouncer',
      'pathFollower',
      'chaser',
      'car',
      'draggable',
    ],
    ...['screenWrap', 'fades'],
  ].map((type, i) => ({ id: `q_${i}`, type, settings: {} }))
  const looks =
    shape.looks.length > 1 ? shape.looks : [...shape.looks, { ...shape.looks[0], id: 'l_2', name: 'Asleep' }]
  const things = [
    thing('Crab', { traits: all, looks }),
    thing('Mothball', walker),
    thing('Message', { kind: 'text', text: 'Hi', looks: [] }),
    thing('Start', { kind: 'button', text: 'Go', looks: [] }),
  ]
  const values = [
    ...(game().values ?? []),
    { id: 'v_over', name: 'Supper is over', type: 'yesNo', start: false },
  ]
  const project = game({ things, values } as Partial<ProjectDoc>)
  for (const ground of ['flat', 'isometric'] as const) {
    for (const side of ['when', 'do'] as const) {
      it(`${side}, ${ground}: every phrase it shows, typed as it stands`, () => {
        const context = pickContext({ ...reading(project), ground }, side, none)
        const shown = [
          ...firstGroups(context),
          ...things.flatMap(({ id }) => thingPhrases(context, { ref: id })),
          ...(side === 'when' ? project.controls : []).flatMap(({ id }) =>
            subjectPhrases(context, { control: id }),
          ),
          ...values.flatMap(({ id }) => subjectPhrases(context, { value: { value: id } })),
        ].flatMap(({ options }) => options.filter(({ chosen }) => chosen.kind === 'step'))
        expect(new Set(shown.map(({ chosen }) => (chosen as { word: string }).word)).size).toBeGreaterThan(
          (side === 'when' ? CONDITION_BY_ID : ACTION_BY_ID).size * 0.75,
        )
        const lost = shown.flatMap(({ text }) => {
          const found = searchPhrases(context, text)[0]?.text
          return found === text ? [] : [`${text} => ${found}`]
        })
        expect(lost).toEqual([])
      })
    }
  }
  it('with its gaps filled too', () => {
    const context = (side: 'when' | 'do') => pickContext(reading(project), side, none)
    for (const typed of [
      'Mothball touches the other Mothball',
      'with a 25% chance',
      "Crab is at the scene's edge on the left",
    ])
      expect(searchPhrases(context('when'), typed)[0]?.text).toBe(typed)
    for (const typed of ["change Crab's size by 25", 'move Crab to 120, 60', 'Crab says “Hello there”'])
      expect(searchPhrases(context('do'), typed)[0]?.text).toBe(typed)
    expect(searchPhrases(context('when'), 'with a 25 % chance')[0]?.text).toBe('with a 25% chance')
  })
})

describe('what does not exist yet', () => {
  const empty = { values: [] }
  const made = (side: 'when' | 'do', typed: string, more: Partial<ProjectDoc> = empty) => {
    const [option] = search(side, typed, none, more)
    const chosen = option?.chosen as Chosen
    return chosen.kind === 'makeValue'
      ? {
          text: option?.text,
          hint: option?.hint,
          name: chosen.def.name,
          type: chosen.def.type,
          start: 'start' in chosen.def && chosen.def.start,
        }
      : option?.text
  }
  it('a Value is offered with the phrase that needs it', () => {
    expect(made('do', 'add 1 to score')).toEqual({
      text: 'add 1 to Score',
      hint: 'and make a Value called Score',
      name: 'Score',
      type: 'number',
      start: 0,
    })
    expect(made('do', 'high score goes up')).toMatchObject({ name: 'High score' })
    expect(made('do', 'lose a life')).toMatchObject({ text: 'take 1 from Lives', name: 'Lives' })
    expect(made('when', 'score is 10')).toMatchObject({ text: 'Score is 10', name: 'Score' })
    expect(made('when', 'score > 10')).toMatchObject({ text: 'Score is above 10' })
    expect(JSON.stringify(search('when', 'score > 10', none, empty)[0]?.chosen)).toContain(NEW_VALUE)
  })
  it('but not when the name, or its beginning, is there', () => {
    expect(made('do', 'add 1 to sco', {})).toBe('add 1 to Score')
    expect(made('do', 'add 1 to score', {})).toBe('add 1 to Score')
    expect(made('when', 'crab is 10')).not.toMatchObject({ name: 'Crab' })
  })
  it('a timer is called what was typed', () => {
    expect(best('when', 'the timer bell finishes')).toBe('the timer Bell finishes')
    expect(best('do', 'start the timer bell for 5 seconds')).toBe('start the timer Bell for 5 seconds')
  })
})

describe('defaults that would do nothing', () => {
  const star = { ref: 't_star' }
  const gone = rule('r_gone', [when('x_1', 'copy.noneLeft', { who: star })], [])
  it('nothing is offered at a Thing of which there is none', () => {
    expect(best('do', 'burst confetti', gone)).toBe('burst confetti at Crab')
    expect(best('do', 'remove', gone)).not.toMatch(/Star/)
    expect(
      best(
        'do',
        'confetti',
        rule('r_2', [when('x_1', 'copy.touches', { a: { ref: 't_crab' }, b: star })], []),
      ),
    ).toBe('burst confetti at Crab')
  })
  it('unless it is asked for, or made first', () => {
    expect(best('do', 'burst confetti at star', gone)).toMatch(/Star/)
    const making = { ...gone, do: [act('x_2', 'copy.createAt', { thing: 't_star' })] }
    expect(pickContext(reading(game({}, [making])), 'do', making).absent.size).toBe(0)
    expect([
      ...absentIn({ ...gone, when: gone.when.map((each) => ({ ...each, not: true })) } as Rule),
    ]).toEqual([])
  })
  it('a rule that does something to nobody says so', () => {
    const at = (of: Rule) => nobodyThere(indexProject(game({}, [of]))).get(of.id)
    const burst = act('x_3', 'effect.burst', { at: star })
    expect(at({ ...gone, do: [burst] })).toBe(
      'There is no Star left when this runs, so this does nothing to Star.',
    )
    expect(at({ ...gone, do: [act('x_2', 'copy.createAt', { thing: 't_star' }), burst] })).toBeUndefined()
    expect(at({ ...gone, do: [act('x_2', 'effect.burst', { at: { ref: 't_crab' } })] })).toBeUndefined()
    expect(at({ ...gone, do: [{ ...burst, off: true }] })).toBeUndefined()
    const inner = { ...rule('r_in', [], [burst]) }
    expect(nobodyThere(indexProject(game({}, [{ ...gone, rules: [inner] }]))).get('r_in')).toContain(
      'no Star',
    )
  })
  it('in the list it comes last, and says so', () => {
    const groups = firstGroups(pickContext(reading(game({}, [gone])), 'do', gone))
    const at = (title: string) => groups.findIndex((group) => group.title === title)
    expect(at('Already in this rule')).toBe(-1)
    expect(at('None left when this runs')).toBeGreaterThan(at('More'))
  })
  it('a way out has no side until one is chosen', () => {
    expect(best('when', 'crab is outside the scene')).toBe('Crab is outside the scene')
    expect(best('when', 'crab is outside the scene on the right')).toBe(
      'Crab is outside the scene on the right',
    )
  })
})

// Two more lists, each written down before anyone looked: one by a critic, one afterwards by the builder. What stands in
// braces is said beside the row, because choosing it does more than the words.
const played = [{ type: 'topDownMover', on: true, settings: {} }]
const counter = {
  ...{ kind: 'text', looks: [] },
  text: {
    content: { f: '"Score " & [v_score]' },
    size: 20,
    colour: '#000000',
    align: 'left',
    width: 9,
    height: 9,
  },
}
/** The first one is the player's. All but the Bullet are placed. */
const playing = (names: string[], more: Partial<ProjectDoc> = {}): ProjectDoc => {
  const things = [
    ...names.map((name, i) => thing(name, i === 0 ? { traits: played } : {})),
    { ...thing('Counter', counter), name: 'Score counter' },
  ]
  const copies = things
    .filter(({ name }) => name !== 'Bullet')
    .map(({ id }, i) => ({ id: `c_${i}`, thing: id, layer: 'l_main', x: 0, y: 0 }))
  const doc = game({ things, values: [{ id: 'v_score', name: 'Score', type: 'number', start: 0 }], ...more })
  return { ...doc, scenes: doc.scenes.map((each, i) => (i === 0 ? { ...each, copies } : each)) } as ProjectDoc
}
const inPlay = (project: ProjectDoc, side: 'when' | 'do', typed: string, own?: Rule): Option[] => {
  const [a, b] = project.things
  const touch = when('x_1', 'copy.touches', { a: { ref: a?.id }, b: { ref: b?.id } } as never)
  const of = own ?? rule('r_new', side === 'do' ? [touch] : [], [])
  return searchPhrases(pickContext(reading(project), side, of), typed)
}
const CRITIC = `
# when
when the player touches a coin => Player touches Coin
when i press space => Action 1 is pressed {Space or Z}
if the score is 10 => Score is 10
when the enemy hits the player => Enemy touches Player
when you click on it => the pointer presses Player
when the game starts => the scene starts
every 2 seconds => every 2 seconds
when lives are 0 => Lives is 0 {and make a Value called Lives}
when all the coins are gone => there is no Coin left
if the player falls off the bottom => Player is outside the scene at the bottom
when the up arrow is pressed => Up is pressed
if player is near the enemy => Player is within 100 of Enemy
when the timer runs out => the timer … finishes
when i hold the right key => Right is held
when the bullet hits the enemy => Bullet touches Enemy
when the player lands on the enemy => Player touches Enemy
after 5 seconds => time in this scene is at least 5 {once, 5 seconds after the scene starts}
when it leaves the screen => Player is not on screen
when you win => there is no Coin left
if the player has the key => there is no Key left {needs another rule: when the player touches key, remove key}
always => always
# do
add 1 to score => add 1 to Score
lose a life => take 1 from Lives {and make a Value called Lives}
make the coin disappear => remove Coin
play a sound => play sound …
go to the next level => go to the next scene
game over => end the game: lost, saying “Game over”
you win => end the game: won, saying “You win!”
move left => move Player by -8, 0
shoot a bullet => create Bullet at Player {and launch it the way Player goes}
make the enemy chase the player => switch Enemy to Chaser {and give Enemy the trait Chaser, after Player}
restart the game => restart the game
show a message saying hello => make Message read “hello” {and place a Thing for it, empty until then}
make it bigger => change Coin's size by 10
spawn a new enemy => create Enemy at 100, 40
go back to the start => send Player back to where it started
make it spin => change Coin's angle by 10 {10 degrees each time the rule runs}
bounce off the walls => switch Coin to Bouncer {and give Coin the trait Bouncer}
speed up => set Player's Top-down Mover top speed to 240 {it is 160 now}
wait 2 seconds => start the timer Wait for 2 seconds {and put the rest in a rule below, for when it finishes}
make the camera follow the player => turn on Camera Target for Player {and give Player the trait Camera Target}
put it in a random place => move Coin somewhere in the scene
move the coin somewhere else => move Coin somewhere in the scene
create a coin somewhere => create Coin somewhere in the scene
put a coin in a random place => create Coin somewhere in the scene
stop the music => stop the music
kill the enemy => remove Enemy
turn around => turn Player to face Player's direction + 180 {the other way}
explode => burst spark at Player
set lives to 3 => set Lives to 3 {and make a Value called Lives}
play sound pick up => play sound … {then choose or make the sound}
chase the player => switch Coin to Chaser {and give Coin the trait Chaser, after Player}
a message saying hello => make Message read “hello” {and place a Thing for it, empty until then}
back to the start => send Player back to where it started
`
const LATER = `
# when
crab bumps into gull => Crab touches Gull
crab is hit by gull => Crab touches Gull
crab eats star => Crab touches Star
all stars are gone => there is no Star left
i hold the up arrow => Up is held
mouse over crab => the pointer is over Crab
score gets to 20 => Score is at least 20
score bigger than 5 => Score is above 5
time is up => the timer … finishes
every second => every 1 second
at the start => the scene starts
crab falls off the screen => Crab is not on screen
gull gets close to crab => Gull is within 100 of Crab
sometimes => with a 25% chance
gull sees crab => Gull is facing Crab, within 45 degrees
level begins => the scene starts
health is zero => Health is 0 {and make a Value called Health}
crab stops moving => Crab is not moving
crab is on top of bubble => Crab is touching Bubble
nobody is left => there is no Bubble left
i let go of space => Action 1 is let go {Space or Z}
space is pressed => Action 1 is pressed {Space or Z}
10 stars collected => Stars collected is at least 10 {and make a Value called Stars collected}
# do
lose one heart => take 1 from Heart {and make a Value called Heart}
gain 5 points => add 5 to Score
score goes up by 2 => add 2 to Score
gull disappears => remove Gull
delete the star => remove Star
make another gull => create Gull at 100, 40
spawn 3 stars => create Star somewhere in the scene {3 times}
spawn 3 stars in random places => create Star somewhere in the scene {3 times}
crab goes faster => set Crab's Top-down Mover top speed to 240 {it is 160 now}
slow down the gull => change Gull's speed across by -10
freeze the crab => stop Crab
hide the star => hide Star
make crab invisible => hide Crab
show crab again => show Crab
next level => go to the next scene
start over => restart this scene
try again => restart this scene
play a beep => play sound … {then choose or make the sound}
shake the screen => shake the screen with strength 6 for 0.3 seconds
say ouch => Crab says “ouch”
gull says get out => Gull says “get out”
show well done => make Message read “well done” {and place a Thing for it, empty until then}
teleport crab to bubble => move Crab to Bubble
push the crab back => launch Crab away from Bubble at speed 300
gull follows crab => switch Gull to Chaser {and give Gull the trait Chaser, after Crab}
gull runs away from crab => switch Gull to Chaser {and give Gull the trait Chaser, away from Crab}
face the other way => turn Crab to face Crab's direction + 180 {the other way}
shrink the crab => change Crab's size by -10
blow up the gull => burst spark at Gull
double the score => set Score to Score * 2
set score to zero => set Score to 0
throw a star at the gull => create Star at Crab {and launch it towards Gull}
walk left => move Crab by -8, 0
make it quiet => stop all sounds
i won => end the game: won, saying “You win!”
crab dies => remove Crab
set the timer to 30 => start the timer … for 30 seconds
`
describe.each([
  ['a critic', CRITIC, playing(['Player', 'Coin', 'Enemy', 'Key', 'Bullet'])],
  ['the builder', LATER, playing(['Crab', 'Bubble', 'Gull', 'Star'])],
] as const)('phrases written down by %s', (_, list, project) => {
  for (const side of ['when', 'do'] as const)
    it.each(said(side, list))(`${side} %s`, (typed, wanted) => {
      const [option] = inPlay(project, side, typed)
      expect(`${option?.text}${option?.hint ? ` {${option.hint}}` : ''}`).toBe(wanted)
    })
})

describe('no guess that looks right and is not', () => {
  const project = playing(['Player', 'Coin', 'Enemy', 'Bullet'])
  const chosen = (typed: string, side: 'when' | 'do' = 'do') =>
    inPlay(project, side, typed)[0]?.chosen as never
  it('words that begin with something to do never become a Value', () => {
    for (const typed of [
      'play sound pick up',
      'speed up',
      'jump up',
      'add 1 to play sound',
      'add 1 to jump high',
      'it goes up',
      'set jump to 3',
    ])
      for (const option of inPlay(project, 'do', typed))
        expect(option.chosen.kind, typed).not.toBe('makeValue')
    for (const typed of ['it is 5', 'jump is 3', 'every is 2'])
      for (const option of inPlay(project, 'when', typed))
        expect(option.chosen.kind, typed).not.toBe('makeValue')
  })
  it('whatever a row makes besides its step, the row says', () => {
    const all = `${CRITIC}${LATER}`.split('\n').flatMap((line) => {
      const typed = line.split(' => ')[0] ?? ''
      return [...inPlay(project, 'when', typed), ...inPlay(project, 'do', typed)]
    })
    const makes = all.filter(
      ({ chosen: each }) =>
        each.kind === 'makeValue' ||
        (each.kind === 'step' && (each.need || each.more || each.timer || each.once)),
    )
    expect(makes.length).toBeGreaterThan(10)
    for (const { hint, text } of makes) expect(hint, text).toBeTruthy()
  })
  it('what counts down asks for its start; a score does not', () => {
    expect(chosen('lose a life')).toMatchObject({ kind: 'makeValue', ask: 3 })
    expect(chosen('lives are 0', 'when')).toMatchObject({ ask: 3 })
    expect(chosen('lose 5 health')).toMatchObject({ ask: 100 })
    expect(chosen('take 1 from bravery')).toMatchObject({ ask: 10 })
    expect(chosen('set lives to 5')).toMatchObject({ ask: 5 })
    expect(chosen('add 1 to gold')).toMatchObject({ kind: 'makeValue' })
    expect(chosen('add 1 to gold')).not.toHaveProperty('ask')
    expect(startWords('Lives')).toBe('How many lives at the start?')
    expect(startWords('Health')).toBe('How much health at the start?')
  })
  it('a message never writes over a Value', () => {
    for (const typed of ['show a message saying hello', 'write hello', 'show well done', 'you win'])
      for (const { text } of inPlay(project, 'do', typed))
        expect(text, typed).not.toMatch(/make Score counter/)
    const own = {
      ...project,
      things: [...project.things, thing('Sign', { kind: 'text', looks: [] })],
    } as ProjectDoc
    expect(inPlay(own, 'do', 'write hello')[0]?.text).toBe('make Sign read “hello”')
    // Named, it is meant, also when it shows a Value.
    expect(inPlay(project, 'do', 'score counter read "Hi"')[0]?.text).toBe('make Score counter read “Hi”')
    // A rule writes the Score there.
    const writes = act('x_9', 'text.set', { who: { ref: 't_sign' }, text: { f: '"Score " & [v_score]' } })
    const [scene] = own.scenes
    const used = {
      ...own,
      scenes: [{ ...scene, rules: { items: [rule('r_w', [when('x_8', 'scene.starts')], [writes])] } }],
    } as ProjectDoc
    expect(inPlay(used, 'do', 'write hello')[0]).toMatchObject({
      text: 'make Message read “hello”',
      chosen: { need: { kind: 'words' } },
    })
  })
  it('a shot moves, and goes where its maker goes or to who is named', () => {
    expect(chosen('shoot a bullet')).toMatchObject({
      word: 'copy.create',
      more: [
        {
          word: 'copy.launch',
          with: { who: { ref: 't_bullet', as: 'new' }, direction: { f: '[t_player.direction]' } },
        },
      ],
    })
    expect(chosen('enemy shoots a bullet at the player')).toMatchObject({
      with: { at: { ref: 't_enemy' } },
      more: [{ word: 'copy.launchTowards', with: { target: { ref: 't_player' } } }],
    })
  })
  it('a trait that is there is only turned on', () => {
    expect(chosen('enemy chases the player')).toMatchObject({
      word: 'trait.on',
      need: { type: 'chaser', settings: { target: 't_player' } },
    })
    const has = playing(['Player', 'Coin', 'Enemy'])
    const hunting = {
      ...has,
      things: has.things.map((each) =>
        each.name === 'Enemy'
          ? { ...each, traits: [{ type: 'chaser', on: false, settings: { target: 't_player' } }] }
          : each,
      ),
    } as ProjectDoc
    expect(inPlay(hunting, 'do', 'enemy chases the player')[0]).toMatchObject({
      text: 'switch Enemy to Chaser',
    })
    expect(inPlay(hunting, 'do', 'enemy chases the player')[0]?.chosen).not.toHaveProperty('need')
    // It goes after somebody else, or the other way: that is set as well.
    const more = (typed: string) => inPlay(hunting, 'do', typed)[0]?.chosen
    const set = { word: 'trait.set', with: { trait: 'chaser', who: { ref: 't_enemy' } } }
    expect(more('enemy chases the coin')).toMatchObject({
      word: 'trait.on',
      more: [{ ...set, with: { ...set.with, setting: 'target', to: 't_coin' } }],
    })
    expect(more('enemy runs away from the player')).toMatchObject({
      word: 'trait.on',
      more: [{ ...set, with: { ...set.with, setting: 'mode', to: 'away' } }],
    })
  })
  it('landing on somebody needs falling, where there is such a thing', () => {
    const walks = playing(['Player', 'Coin', 'Enemy'])
    const jumping = {
      ...walks,
      things: walks.things.map((each) =>
        each.name === 'Player'
          ? { ...each, traits: [{ type: 'platformWalker', on: true, settings: {} }] }
          : each,
      ),
    } as ProjectDoc
    expect(inPlay(jumping, 'when', 'player lands on the enemy')[0]).toMatchObject({
      text: 'Player touches Enemy',
      hint: 'while Player is falling',
      chosen: { more: [{ word: 'platformWalker.isFalling' }] },
    })
  })
  it('talk in a rule that stays true starts once', () => {
    const near = when('x_1', 'copy.isNear', { a: { ref: 't_player' }, b: { ref: 't_enemy' } } as never)
    const [first_] = inPlay(project, 'do', 'player says hello', rule('r_new', [near], []))
    expect(first_).toMatchObject({ hint: 'once, when it becomes true', chosen: { once: true } })
    expect(inPlay(project, 'do', 'player says hello')[0]?.chosen).not.toHaveProperty('once')
    const paced = { ...rule('r_new', [near], []), pace: { kind: 'atMostEvery', seconds: 3 } } as Rule
    expect(inPlay(project, 'do', 'player says hello', paced)[0]?.chosen).not.toHaveProperty('once')
  })
  it('nothing odd stands beside a number that is added', () => {
    for (const typed of ['add 1 to score', 'add 1 to gold'])
      for (const { text } of inPlay(project, 'do', typed)) expect(text).toMatch(/^add 1/)
  })
  it('one way for it to end, and other things to do then', () => {
    const all = inPlay(project, 'do', 'game over').map(({ text }) => text)
    expect(all.filter((text) => text.startsWith('end the game'))).toHaveLength(1)
    expect(all).toContain('restart the game')
  })
  it('the end of the game says its real words, which follow the result', () => {
    const words = (with_: object) =>
      describeStep(reading(project), none, act('x_1', 'game.end', with_ as never), {
        ...{ mentions: [], actions: [], looks: [], statements: [] },
      }).text
    expect(words({})).toBe('end the game: won, saying “You win!”')
    expect(words({ result: 'lost', words: null })).toBe('end the game: lost, saying “Game over”')
    expect(words({ result: 'neither' })).toBe('end the game: neither won nor lost, saying “The end”')
    expect(words({ result: 'lost', words: 'Oh no' })).toBe('end the game: lost, saying “Oh no”')
  })
})

describe('true too soon', () => {
  const lives = (start: number) => [{ id: 'v_lives', name: 'Lives', type: 'number', start }]
  const over = rule(
    'r_over',
    [when('x_1', 'value.compare', { left: { f: '[v_lives]' }, op: '=', right: 0 })],
    [act('x_2', 'game.end', { result: 'lost' })],
  )
  const begin = rule(
    'r_begin',
    [when('x_3', 'scene.starts')],
    [act('x_4', 'value.set', { value: { value: 'v_lives' }, to: 3 })],
  )
  const hit = rule(
    'r_hit',
    [when('x_5', 'pointer.pressed')],
    [act('x_6', 'value.take', { value: { value: 'v_lives' } })],
  )
  const found = (rules: Rule[], start = 0, more: object = {}) =>
    tooSoon(
      indexProject(game({ values: lives(start), ...more } as Partial<ProjectDoc>, rules)),
      (name) => startFor(name, 'value.take') ?? 0,
    ).get('r_over')
  it('a later rule sets the number, but too late', () => {
    expect(found([over, begin])).toEqual({
      words:
        'Lives starts at 0, so this is true as soon as the game starts. Rule 2 sets it to 3, but rules run from top to bottom, so that comes too late.',
      ...{ value: 'v_lives', name: 'Lives', start: 3 },
    })
  })
  it('nothing sets it, though it is taken from', () => {
    expect(found([over, hit])).toMatchObject({ start: 3 })
    expect(found([over, hit])?.words).toBe('Lives starts at 0, so this is true as soon as the game starts.')
  })
  it('not when it is in order, or may be meant', () => {
    expect(found([begin, over])).toBeUndefined()
    expect(found([over, begin], 3)).toBeUndefined()
    expect(found([over])).toBeUndefined()
    expect(found([{ ...over, off: true }, begin])).toBeUndefined()
    expect(found([over, { ...begin, off: true }])).toBeUndefined()
    const both = { ...over, when: [...over.when, when('x_9', 'pointer.pressed')] }
    expect(found([both, begin])).toBeUndefined()
  })
  it('in the shared rules too', () => {
    const shared = found([begin], 0, { sharedRules: { items: [over] } })
    expect(shared?.words).toContain('Rule 1 sets it to 3')
  })
})

// What a critic typed into a game about torches, and what the Rulebook itself had written there.
describe('what is there comes before what is new', () => {
  const torch = thing('Torch', { values: [{ id: 'v_fuel', name: 'Fuel', type: 'number', start: 100 }] })
  const more = { things: [torch, thing('Crab')], values: [] }
  const first_ = (side: 'when' | 'do', typed: string, with_: object = more) =>
    search(side, typed, none, with_ as Partial<ProjectDoc>)[0]
  it.each([
    ['set torch size to 50', "set Torch's size to 50"],
    ['set size of torch to 50', "set Torch's size to 50"],
    ["set the torch's size to 50", "set Torch's size to 50"],
    ['set torch size to fuel', "set Torch's size to Torch's Fuel"],
    ['set torch size to torch fuel', "set Torch's size to Torch's Fuel"],
    ['set torch size to fuel / 2', "set Torch's size to Torch's Fuel / 2"],
    ['take 1 from fuel of torch', "take 1 from Torch's Fuel"],
    ['take 1 from torch fuel', "take 1 from Torch's Fuel"],
    ['set fuel of torch to 5', "set Torch's Fuel to 5"],
    ['move torch by fuel, 0', "move Torch by Torch's Fuel, 0"],
  ])('%s', (typed, wanted) => {
    const [option, ...rest] = search('do', typed, none, more as Partial<ProjectDoc>)
    expect(option?.text).toBe(wanted)
    expect(rest.filter(({ chosen }) => chosen.kind === 'makeValue')).toEqual([])
  })
  it('in conditions too', () => {
    expect(first_('when', 'torch fuel is 0')?.text).toBe("Torch's Fuel is 0")
    expect(first_('when', 'fuel of torch is below 10')?.text).toBe("Torch's Fuel is below 10")
    expect(first_('when', "crab is within torch's fuel of torch")?.text).toBe(
      "Crab is within Torch's Fuel of Torch",
    )
  })
  it('a Value of the game is meant before one of a Thing', () => {
    const both = { ...more, values: [{ id: 'v_all', name: 'Fuel', type: 'number', start: 1 }] }
    expect(first_('do', 'set torch size to fuel', both)?.text).toBe("set Torch's size to Fuel")
  })
  it('little words are no part of a new name', () => {
    expect(first_('do', 'take 1 from lives')).toMatchObject({
      text: 'take 1 from Lives',
      hint: 'and make a Value called Lives',
    })
    for (const typed of [
      'take 1 from lives',
      'take from lives',
      'add 1 to the gold',
      'set of gold to 5',
      'lose 1 from lives',
    ])
      for (const { chosen } of search('do', typed, none, more as Partial<ProjectDoc>))
        if (chosen.kind === 'makeValue')
          expect(chosen.def.name, typed).not.toMatch(/\b(?:from|to|of|the|by)\b/i)
  })
  it('a name that is not there is said', () => {
    expect(first_('do', 'set crab size to petrol')).toBeUndefined()
    const context = pickContext(reading(game(more as Partial<ProjectDoc>)), 'do', none)
    expect(whyNothing(context, 'set crab size to petrol')).toBe(
      "Nothing here is called “petrol”. Type a number, or the name of a Value, such as Torch's Fuel.",
    )
  })
})
describe('words for one and for many', () => {
  const words = (step: object, things: Thing[], own: Rule = none) =>
    describeStep(reading(game({ things }, [own])), own, step as never, {
      ...{ mentions: [], actions: [], looks: [], statements: [] },
    }).text
  it('one second, an Apple, nobody else, no Snacks', () => {
    const things = [thing('Apple'), thing('Unicorn'), thing('Crab')]
    expect(words(when('x', 'time.every', { seconds: 1 }), things)).toBe('every 1 second')
    expect(words(when('x', 'time.every', { seconds: 2 }), things)).toBe('every 2 seconds')
    expect(words({ ...when('x', 'copy.noneLeft', { who: { ref: 't_apple' } }), not: true }, things)).toBe(
      'there is an Apple',
    )
    expect(words({ ...when('x', 'copy.noneLeft', { who: { ref: 't_unicorn' } }), not: true }, things)).toBe(
      'there is a Unicorn',
    )
    const pair = { a: { ref: 't_crab' }, b: { ref: 't_crab', as: 'other' } }
    expect(words({ ...when('x', 'copy.isTouching', pair as never), not: true }, things)).toBe(
      'Crab is touching no other Crab',
    )
  })
  it('those Fish and those Torches', () => {
    const things = [thing('Crab'), thing('Fish'), thing('Torch')]
    for (const [name, many] of [
      ['fish', 'Fish'],
      ['torch', 'Torches'],
    ]) {
      const own = rule(
        'r_new',
        [when('x_1', 'copy.touches', { a: { ref: 't_crab' }, b: { ref: `t_${name}` } } as never)],
        [],
      )
      const copies = things.flatMap(({ id }) =>
        [1, 2].map((n) => ({ id: `c_${id}${n}`, thing: id, layer: 'l', x: 0, y: 0 })),
      )
      const scenes = [{ ...first, copies, rules: { items: [own] } }] as unknown as ProjectDoc['scenes']
      for (const typed of [`remove ${name}`, `remove those ${many}`])
        expect(search('do', typed, own, { things, scenes })[0]?.text, typed).toBe(`remove those ${many}`)
    }
  })
  it('no capital in the middle', () => {
    const moss = thing('Moss', { values: [{ id: 'v_dew', name: 'Has dew', type: 'yesNo', start: false }] })
    const more = { things: [moss] }
    expect(search('when', 'moss does not have dew', none, more)[0]?.text).toBe('Moss does not have dew')
    expect(search('when', 'moss has dew', none, more)[0]?.text).toBe('Moss has dew')
    expect(search('do', 'mark that moss has dew', none, more)[0]?.text).toBe('mark that Moss has dew')
  })
})
// "Where does a Thing's own number come from?" was the hardest question of a whole game. Now: from typing it.
describe('a Value of a Thing itself', () => {
  const torch = thing('Torch', { values: [{ id: 'v_fuel', name: 'Fuel', type: 'number', start: 100 }] })
  const more = { things: [torch, thing('Crab'), thing('Star')] } as unknown as Partial<ProjectDoc>
  const top = (side: 'when' | 'do', typed: string) => search(side, typed, none, more)[0]
  it.each([
    ['do', 'torch loses 1 fuel', "take 1 from Torch's Fuel"],
    ['do', 'the torches lose 1 fuel', "take 1 from Torch's Fuel"],
    ['do', 'torch gets 5 fuel', "add 5 to Torch's Fuel"],
    ['do', 'give the torch 5 fuel', "add 5 to Torch's Fuel"],
    ['do', 'take 1 fuel from torch', "take 1 from Torch's Fuel"],
    ['do', 'torch fuel goes down by 2', "take 2 from Torch's Fuel"],
    ['when', 'torch runs out of fuel', "Torch's Fuel is 0"],
    ['when', 'torch has less than 5 fuel', "Torch's Fuel is below 5"],
    ['do', 'crab loses a life', 'take 1 from Lives'],
    ['when', 'crab has no lives left', 'Lives is 0'],
    ['do', 'add 1 to crab size', "change Crab's size by 1"],
  ] as const)('%s %s: there already', (side, typed, wanted) => {
    const option = top(side, typed)
    expect(option?.text).toBe(wanted)
    expect(option?.chosen.kind).toBe('step')
  })
  it.each([
    ['do', 'crab loses 1 fuel', "take 1 from Crab's Fuel", 'Fuel', 100],
    ['do', 'set fuel of crab to 5', "set Crab's Fuel to 5", 'Fuel', 5],
    ['do', 'set crab fuel to 5', "set Crab's Fuel to 5", 'Fuel', 5],
    ['when', 'crab health is 0', "Crab's Health is 0", 'Health', 100],
    ['when', 'crab has no health', "Crab's Health is 0", 'Health', 100],
  ] as const)('%s %s: it is offered', (side, typed, wanted, name, ask) => {
    const option = top(side, typed)
    expect(option).toMatchObject({ text: wanted, hint: `and give Crab its own Value ${name}` })
    expect(option?.chosen).toMatchObject({ kind: 'makeValue', of: 't_crab', def: { name }, ask })
  })
  it('a present, a wish or a property is no new number', () => {
    for (const typed of [
      'give crab a hat',
      'crab gets a key',
      'crab gets bigger',
      'crab gets faster',
      'set crab speed to 5',
    ])
      for (const { chosen } of search('do', typed, none, more))
        expect(chosen.kind, typed).not.toBe('makeValue')
  })
  it('a Red Fish is no Fish', () => {
    const fish = { things: [thing('Fish'), { ...thing('Red Fish'), id: 't_red' }] } as Partial<ProjectDoc>
    expect(search('do', 'red fish loses 1 air', none, fish)[0]?.chosen).toMatchObject({ of: 't_red' })
    const bowl = { things: [thing('Fish'), { ...thing('Fish Bowl'), id: 't_bowl' }] } as Partial<ProjectDoc>
    expect(search('when', 'fish bowl water is 0', none, bowl)[0]?.text).toBe("Fish Bowl's Water is 0")
  })
})
it('a size that is there comes before a Value called Size', () => {
  const found = search('do', 'set size to 5')
  expect(found[0]?.text).toBe('set … size to 5')
  expect(found.map(({ chosen }) => chosen.kind)).not.toContain('makeValue')
})
it('"the" is no part of a new name', () => {
  expect(search('do', 'add 1 to the gold')[0]?.text).toBe('add 1 to Gold')
})
it('nobody is "the other Crab" when no Crab was spoken of', () => {
  for (const { text } of search('do', 'remove the other crab')) expect(text).not.toContain('other')
})
it('a Group reads as many', () => {
  const groups = [
    { id: 'g_bad', name: 'Baddies', things: ['t_crab'], values: [] },
  ] as unknown as ProjectDoc['groups']
  expect(search('when', 'there are no baddies left', none, { groups })[0]?.text).toBe(
    'there are no Baddies left',
  )
})

// Whatever is typed: a sentence about something that is there is never below one that makes something.
it('nothing that is there stands below something new', () => {
  const torch = thing('Torch', { values: [{ id: 'v_fuel', name: 'Fuel', type: 'number', start: 100 }] })
  const more = { things: [torch, thing('Crab')] } as unknown as Partial<ProjectDoc>
  const names = [
    'score',
    'lives',
    'fuel',
    'size',
    'torch size',
    'torch fuel',
    'fuel of torch',
    'gold',
    'speed',
    'angle',
    'high score',
    'crab size',
    'opacity',
    'sco',
    'x',
  ]
  for (const name of names)
    for (const typed of [
      `set ${name} to 5`,
      `add 1 to ${name}`,
      `take 1 from ${name}`,
      `${name} goes up by 1`,
      `lose 1 ${name}`,
    ]) {
      const found = search('do', typed, none, more)
      const made = found.findIndex(({ chosen }) => chosen.kind === 'makeValue')
      if (made < 0) continue
      const below = found
        .slice(made)
        .filter(({ text, chosen }) => chosen.kind === 'step' && !text.includes('…'))
      expect(
        below.map(({ text }) => text),
        typed,
      ).toEqual([])
    }
})

it('juice is called an effect, in the rules of an older game too, and "juice" still finds it', () => {
  const step = act(
    'x_1',
    'juice.play',
    { who: { ref: 't_crab' } },
    { juice: { preset: 'explosion', strength: 4 } },
  )
  const own = rule('r_new', [], [step])
  const project = game({}, [own])
  const words = describeStep(reading(project), own, step, explainRule(project, own.id, indexProject(project)))
  expect(words.text).toMatch(/^show an effect on .*Crab$/)
  expect(words.juice?.text).toBe('with big Explosion effect')
  for (const typed of ['juice crab', 'show an effect on crab', 'effect on crab'])
    expect(search('do', typed)[0]?.text, typed).toBe('show an effect on Crab')
})

it('a line without a sound says so, and nothing else does', () => {
  const steps = [act('x_1', 'sound.play'), act('x_2', 'music.play'), act('x_3', 'copy.remove', { who: null })]
  const own = rule('r_new', [], [...steps, { ...act('x_4', 'sound.play'), off: true }])
  const project = game({}, [own])
  const why = explainRule(project, own.id, indexProject(project))
  expect(own.do.map((step) => describeStep(reading(project), own, step, why).silent)).toEqual([
    'No sound chosen yet',
    'No music chosen yet',
    undefined,
    undefined,
  ])
})

describe('found by people who played', () => {
  const walker = (by?: string) => [
    { type: 'platformWalker', on: true, settings: by ? { controlledBy: by } : {} },
  ]
  const world = (names: Record<string, object>, rules: Rule[] = []) => {
    const doc = playing(['Nobody'], {
      things: Object.entries(names).map(([name, more]) => thing(name, more)),
    } as Partial<ProjectDoc>)
    return {
      ...doc,
      things: doc.things,
      scenes: doc.scenes.map((each, i) => (i ? each : { ...each, rules: { items: rules } })),
    } as ProjectDoc
  }
  const found = (project: ProjectDoc, typed: string, of: Rule = none) =>
    searchPhrases(pickContext(reading(project), 'do', of), typed)
  const texts = (...args: Parameters<typeof found>) => found(...args).map(({ text }) => text)
  const meets = (a: string, b: string, acts: Rule['do'] = []) =>
    rule(`r_${a}${b}`, [when('x_m', 'copy.touches', { a: { ref: `t_${a}` }, b: { ref: `t_${b}` } })], acts)
  const removes = (who: string) => act('x_r', 'copy.remove', { who: { ref: `t_${who}` } })
  const anywhere = /^create Fish somewhere in the scene$/

  it('what was just touched is made somewhere else, and there as well', () => {
    const sea = world({ Cat: { traits: played }, Fish: {}, Gull: {} })
    for (const typed of ['create fish', 'make another fish', 'spawn a new fish'])
      for (const who of ['cat', 'gull']) {
        const [first_, second] = found(sea, typed, meets(who, 'fish'))
        expect(first_?.text, typed).toMatch(anywhere)
        expect(second?.text).toMatch(/^create Fish at (?:that )?(?:Cat|Gull)$/)
      }
  })
  it('so is what the player collects, in every rule', () => {
    const rules = [meets('cat', 'fish', [removes('fish')])]
    const every = rule('r_e', [when('x_e', 'time.every', { seconds: 2 })], [])
    const sea = world({ Cat: { traits: played }, Fish: {}, Gull: {} }, rules)
    expect(texts(sea, 'create fish', every)[0]).toMatch(anywhere)
    expect(texts(sea, 'create gull', every)[0]).not.toMatch(/somewhere/)
    // What somebody else takes away may belong anywhere: nothing is known of it.
    const taken = world({ Cat: { traits: played }, Fish: {}, Gull: {} }, [
      meets('gull', 'fish', [removes('fish')]),
    ])
    expect(texts(taken, 'create fish', every)[0]).not.toMatch(/somewhere/)
  })
  it('what is shot comes from who shoots it', () => {
    const shots = [
      {
        Cat: { traits: played },
        Bolt: { traits: [{ type: 'projectile', on: true, settings: {} }] },
        Gull: {},
      },
      { Cat: { traits: played }, Bolt: {}, Gull: {} },
    ]
    const fire = act('x_l', 'copy.launch', { who: { ref: 't_bolt' }, direction: 0 })
    for (const [i, things] of shots.entries()) {
      const rules = [meets('cat', 'bolt', [removes('bolt')]), ...(i ? [rule('r_f', [], [fire])] : [])]
      expect(texts(world(things, rules), 'create bolt', meets('cat', 'gull'))[0]).toMatch(
        /^create Bolt at (?:that )?Cat/,
      )
    }
  })
  it('a trait that walks already says so, before a step that would fight it', () => {
    const side = world({ Crab: { traits: walker() }, Slime: { traits: walker('patrol') }, Rock: {} })
    const held = rule('r_h', [when('x_h', 'input.held', { control: side.controls[1]?.id ?? null })], [])
    for (const of of [none, held])
      for (const typed of ['Crab walks right', 'crab moves left', 'move crab right']) {
        const [first_, second] = found(side, typed, of)
        expect(first_).toMatchObject({
          text: 'Crab walks with the arrow keys already',
          hint: 'Platform Walker: see its settings',
          chosen: { kind: 'already', thing: 't_crab', trait: 'platformWalker' },
        })
        expect(second?.text).toMatch(/^move Crab by -?8, 0$/)
      }
    expect(texts(side, 'slime walks left')[0]).toBe('Slime walks back and forth by itself already')
    expect(texts(side, 'crab goes up')[0]).toBe('move Crab by 0, -8')
    // So far and no further, or a push: that is something else.
    expect(texts(side, 'move crab right 50')[0]).toBe('move Crab by 50, 0')
    expect(texts(side, 'crab moves right', meets('crab', 'rock'))[0]).toBe('move Crab by 8, 0')
    const ruled = world({ Crab: { traits: walker('rules') } })
    expect(texts(ruled, 'crab walks right')[0]).toBe('move Crab by 8, 0')
  })
  it('with the keys that the game has', () => {
    const flat = world({ Crab: { traits: played } })
    expect(texts(flat, 'crab walks up')[0]).toBe('Crab moves with the arrow keys already')
    const controls = flat.controls.map((each) =>
      each.role === 'left'
        ? { ...each, keys: ['KeyQ'] }
        : each.role === 'right'
          ? { ...each, keys: ['KeyE'] }
          : each,
    )
    expect(texts({ ...flat, controls }, 'crab walks up')[0]).toBe('Crab moves with Q and E already')
    const across = world({
      Crab: { traits: [{ type: 'topDownMover', on: true, settings: { directions: 'leftRight' } }] },
    })
    expect(texts(across, 'crab walks up')[0]).toBe('move Crab by 0, -8')
  })
  it('without one, the trait comes before the step', () => {
    const [first_, second] = found(world({ Crab: {} }), 'Crab walks right')
    expect(first_).toMatchObject({
      text: 'switch Crab to Top-down Mover',
      hint: 'and give Crab the trait Top-down Mover, to move with the arrow keys',
      chosen: { need: { kind: 'trait', type: 'topDownMover' } },
    })
    expect(second?.text).toBe('move Crab by 8, 0')
    // Where somebody walks and jumps, another one walks by itself.
    expect(found(world({ Crab: { traits: walker() }, Slime: {} }), 'slime walks right')[0]).toMatchObject({
      hint: 'and give Slime the trait Platform Walker, to walk back and forth by itself',
      chosen: { need: { type: 'platformWalker', settings: { controlledBy: 'patrol' } } },
    })
    expect(texts(world({ Crab: { traits: played }, Slime: {} }), 'slime walks right')[0]).toBe(
      'move Slime by 8, 0',
    )
  })
})

describe('misspelt', () => {
  const orchard = { things: [thing('Crab'), thing('Star'), thing('Apple'), thing('Ball')] }
  it.each([
    ['when', 'crab tuches star', 'Crab touches Star'],
    ['when', 'crab toches aple', 'Crab touches Apple'],
    ['when', 'crba tuches appel', 'Crab touches Apple'],
    ['when', 'crab colides with star', 'Crab touches Star'],
    ['when', 'score is more then 10', 'Score is above 10'],
    ['when', 'scroe is 10', 'Score is 10'],
    ['when', 'the sceen starts', 'the scene starts'],
    ['do', 'remov aple', 'remove Apple'],
    ['do', 'rmeove star', 'remove Star'],
    ['do', 'destory star', 'remove Star'],
    ['do', 'add 1 to scroe', 'add 1 to Score'],
    ['do', 'show staar', 'show Star'],
    ['do', 'lose a lfe', 'take 1 from Lives'],
    ['do', 'crba sasy helo', 'Crab says “helo”'],
  ] as const)('%s %s', (side, typed, wanted) => expect(best(side, typed, none, orchard)).toBe(wanted))
  it('never comes before what was typed', () => {
    const more = { things: [...orchard.things, thing('Bell'), thing('Appel')] }
    expect(best('when', 'crab touches ball', none, more)).toBe('Crab touches Ball')
    expect(best('when', 'crab touches bell', none, more)).toBe('Crab touches Bell')
    expect(best('when', 'crab touches appel', none, more)).toBe('Crab touches Appel')
    expect(best('do', 'crab says helo', none, more)).toBe('Crab says “helo”')
    // Another word is another thing.
    expect(search('when', 'crab touches bell', none, orchard)).toEqual([])
    // A new name can still be made.
    expect(search('do', 'add 1 to scroe', none, orchard).map(({ hint }) => hint)).toContain(
      'and make a Value called Scroe',
    )
    expect(best('do', 'add 1 to store', none, orchard)).toBe('add 1 to Store')
  })
  it('a name in a gap', () => {
    const groups = [
      {
        title: '',
        options: thingPhrases(pickContext(reading(game()), 'do', none), { ref: 't_crab' }).flatMap(
          ({ options }) => options,
        ),
      },
    ]
    const found = (typed: string) => filterOrMend(groups, typed)[0]?.options[0]?.text
    expect(found('remvoe')).toBe('remove Crab')
    expect(found('remove')).toBe('remove Crab')
    expect(found('xyzzy')).toBeUndefined()
  })
  /** One slip in one word of every phrase above. */
  it('nearly all that is above is still found with a slip in it', () => {
    const slips = [
      (word: string, i: number) => word.slice(0, i) + word.slice(i + 1),
      (word: string, i: number) => word.slice(0, i) + word[i] + word.slice(i),
      (word: string, i: number) => word.slice(0, i - 1) + word[i] + word[i - 1] + word.slice(i + 1),
    ]
    let [right, wrong, all] = [0, 0, 0]
    for (const side of ['when', 'do'] as const) {
      for (const [typed, wanted] of said(side)) {
        for (const { 0: word, index } of typed.matchAll(/[a-z]{4,}/g)) {
          for (const make of slips) {
            const slipped = make(word, 2)
            if (slipped === word) continue
            const found = best(side, typed.slice(0, index) + slipped + typed.slice(index + word.length))
            all++
            if (found === wanted) right++
            else if (found !== undefined) wrong++
          }
        }
      }
    }
    expect(all).toBeGreaterThan(900)
    expect(right / all).toBeGreaterThan(0.93)
    expect(wrong / all).toBeLessThan(0.03)
    // More than 900 searches: a busy computer needs more than the usual five seconds.
  }, 60_000)
})
