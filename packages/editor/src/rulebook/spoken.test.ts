// What children say, word for word, and what the box makes of it.
import { indexProject, type ProjectDoc, type Rule, type Thing } from '@knockabout/model'
import { describe, expect, it } from 'vitest'
import { act, beach, rule } from '../../../model/src/testing.ts'
import { setAlways } from './commands.ts'
import { pickContext } from './phrases.ts'
import { likelyCauses, spokenWhole } from './spoken.ts'

const base = beach()
const [bubble] = base.things as [Thing]
const thing = (name: string, traits: unknown[] = []): Thing =>
  ({
    ...bubble,
    id: `t_${name.toLowerCase()}`,
    name,
    plural: undefined,
    traits,
    values: [],
  }) as unknown as Thing
const [scene] = base.scenes as [ProjectDoc['scenes'][0]]
const walks = { type: 'topDownMover', on: true, settings: { controlledBy: 'player1', topSpeed: 160 } }
const things = [
  thing('Knight', [walks]),
  thing('Dragon'),
  thing('Tree', [{ type: 'solid', on: true, settings: {} }]),
  thing('Cake'),
  thing('Coin'),
  thing('Spikes'),
  thing('Flag'),
]
const copy = (n: number, name: string) => ({
  id: `c_${n}`,
  thing: `t_${name}`,
  layer: 'l_main',
  x: 9 * n,
  y: 9,
})
const doc: ProjectDoc = {
  ...base,
  things,
  values: [
    { id: 'v_score', name: 'Score', type: 'number', start: 0 },
    { id: 'v_lives', name: 'Lives', type: 'number', start: 3 },
  ],
  scenes: [
    {
      ...scene,
      copies: ['knight', 'dragon', 'tree', 'cake', 'coin', 'coin', 'spikes', 'flag'].map((name, n) =>
        copy(n, name),
      ),
      values: [],
      rules: { items: [] },
    } as unknown as ProjectDoc['scenes'][0],
  ],
}
const contextOf = (of: Rule = rule('r_new', [], []), project = doc) =>
  pickContext({ project, index: indexProject(project), book: scene.id, ground: 'flat' }, 'when', of)
const says = (typed: string, project = doc) =>
  spokenWhole(contextOf(undefined, project), typed).map(({ text }) => text)

describe('a whole sentence', () => {
  it.each([
    ['the dragon chases the knight', 'Always: Dragon: Chaser, towards Knight'],
    ['the dragon runs away from the knight', 'Always: Dragon: Chaser, away from Knight'],
    ['the knight is fast', 'Always: Knight: Top-down Mover: top speed 240'],
    ['the knight hides behind trees', 'hide Knight while Knight is touching Tree, otherwise show Knight'],
    ['the knight hides behind the tree', 'hide Knight while Knight is touching Tree, otherwise show Knight'],
    ['knight wins', 'end the game: won, saying “You win!”'],
    ['the dragon wins', 'end the game: lost, saying “Game over”'],
    ['the knight dies', 'end the game: lost, saying “Game over”'],
  ])('%s', (typed, expected) => expect(says(typed)[0]).toBe(expected))
  it('something nice is taken, and keeping it is beside it', () => {
    const [first, second, ...rest] = says('the cake makes the knight fast')
    expect(first).toMatch(/^When Knight touches Cake, do set .*top speed to 240 then remove (?:that )?Cake$/)
    expect(second).toMatch(/^When Knight touches Cake, do set .*top speed to 240$/)
    expect(rest).toEqual([])
    expect(says('the coin gives 5 points')).toEqual([
      'When Knight touches Coin, do add 5 to Score then remove Coin',
      'When Knight touches Coin, do add 5 to Score',
    ])
  })
  it('what hurts stays, and removing it is beside it', () => {
    expect(says('spikes hurt the knight')).toEqual([
      'When Knight touches Spikes, do take 1 from Lives',
      'When Knight touches Spikes, do take 1 from Lives then remove Spikes',
    ])
    expect(says('the tree makes the knight slow')[0]).not.toContain('remove')
    // A present, but it blocks the way: it is no thing that one picks up.
    expect(says('the tree makes the knight bigger')[0]).not.toContain('remove')
  })
  it('what kills the player ends the game, and needs nothing more', () => {
    expect(says('the dragon kills the knight')).toEqual([
      'When Knight touches Dragon, do end the game: lost, saying “Game over”',
    ])
  })
  it.each([
    'knight touches cake',
    'the scene starts',
    'score is 10',
    'the knight florbs the cake',
    'the dragon dies',
  ])('is not made of %s', (typed) => expect(says(typed)).toEqual([]))
  it('is only for an empty rule', () => {
    const begun = rule('r_new', [], [act('x_1', 'scene.restart')])
    expect(spokenWhole(contextOf(begun), 'the dragon chases the knight')).toEqual([])
  })
})
describe('a trait from the start', () => {
  const chosen = spokenWhole(contextOf(), 'the dragon chases the knight')[0]?.chosen
  if (chosen?.kind !== 'always') throw new Error('It should be always so.')
  const changed = setAlways.run(doc, chosen as Parameters<typeof setAlways.run>[1]) as ProjectDoc
  const dragon = changed.things.find(({ name }) => name === 'Dragon')
  it('is switched on, hunts from anywhere, and is the only way it moves', () => {
    expect(dragon?.traits.filter(({ on }) => on)).toMatchObject([
      { type: 'chaser', settings: { target: 't_knight', range: 0 } },
    ])
    const bouncing = {
      ...doc,
      things: doc.things.map((each) =>
        each.name === 'Dragon' ? thing('Dragon', [{ type: 'bouncer', on: true, settings: {} }]) : each,
      ),
    }
    const again = setAlways.run(bouncing, chosen as Parameters<typeof setAlways.run>[1]) as ProjectDoc
    const on = again.things.find(({ name }) => name === 'Dragon')?.traits.filter((each) => each.on)
    expect(on?.map(({ type }) => type)).toEqual(['chaser'])
  })
  it('that is there already says so', () => {
    const [first] = spokenWhole(contextOf(undefined, changed), 'the dragon chases the knight')
    expect(first?.text).toBe('Dragon has this already: Chaser, towards Knight')
    expect(first?.chosen).toMatchObject({ kind: 'already', thing: 't_dragon', trait: 'chaser' })
  })
})
describe('why it ends', () => {
  it('is offered from what is in the scene', () => {
    const won = rule('r_new', [], [act('x_1', 'game.end', { result: 'won' })])
    expect(likelyCauses(contextOf(won)).map(({ text }) => text)).toEqual([
      'Knight touches Flag',
      'there is no Coin left',
    ])
    const lost = rule('r_new', [], [act('x_1', 'game.end', { result: 'lost' })])
    expect(likelyCauses(contextOf(lost)).map(({ text }) => text)).toEqual(['Lives is 0'])
    expect(likelyCauses(contextOf())).toEqual([])
  })
})
