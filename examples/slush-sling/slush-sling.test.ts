import { pictureMemory } from '@knockabout/runtime'
import { describe, expect, test } from 'vitest'
import { findings, type Game, nearest, play, rulesOf } from '../shared/testing.ts'
import { makeProject } from './project.ts'

const project = makeProject()
const RED = ['i_red_left', 'i_red_right', 'i_red_up', 'i_red_down'] as const
const BLUE = ['i_blue_left', 'i_blue_right', 'i_blue_up', 'i_blue_down'] as const
const plaza = (seed = 1) => play(project, { seed, sceneId: 's_plaza' })
const [score, carrying] = [
  (game: Game, who = 't_red') => Number(game.one(who).values.v_score),
  (game: Game, who = 't_red') => Number(game.one(who).values.v_carrying),
]
const put = (game: Game, thing: string, x: number, y: number) =>
  game.runtime.placeCopy(game.one(thing).serial, { x, y })
/** Fetch the nearest scoop, and bring it home. */
function walk(game: Game, who: 't_red' | 't_blue' = 't_red') {
  const me = game.one(who)
  const scoops = [...game.all('t_scoop'), ...game.all('t_gold')]
  const to = carrying(game, who) > 0 ? game.one(`${who}_stand`) : nearest(me, scoops)
  return to ? game.towards(me, to, who === 't_red' ? RED : BLUE) : []
}
async function friends() {
  const game = await play(project)
  game.click(game.one('t_two'))
  return game
}

describe('the project', () => {
  test('has nothing the maker would complain of, and few rules, each with words of its own', () => {
    expect(findings(project)).toEqual([])
    const rules = rulesOf(project)
    expect(rules.length).toBeLessThan(40)
    expect(rules.filter(({ note }) => !note)).toEqual([])
    for (const { id } of project.scenes) expect(pictureMemory(project, id)).toBeLessThan(64)
  })
  test('everything in it is ours, and free', () => {
    for (const { author, licence } of project.assets)
      expect([author, licence]).toEqual(['Knockabout contributors', 'CC0-1.0'])
  })
})

describe('one player', () => {
  test('who does nothing loses, and is told so', async () => {
    const game = await plaza()
    game.hold([], 90 * 60 + 5)
    expect(game.end()).toMatchObject({ result: 'lost' })
    expect(game.end()?.words).toBe(`The computer wins, ${score(game, 't_blue')} to 0`)
  })
  test('sells the first scoop within ten seconds, and wins', async () => {
    const game = await plaza()
    let first = 0
    for (let step = 1; !game.end() && step < 5500; step++) {
      game.hold(walk(game))
      if (first === 0 && score(game) > 0) first = step / 60
    }
    expect(first).toBeGreaterThan(0)
    expect(first).toBeLessThan(10)
    expect(game.end()).toMatchObject({ result: 'won' })
    expect(game.end()?.words).toBe(`Red wins, ${score(game)} to ${score(game, 't_blue')}!`)
  })
  test('who dawdles a third of the time still wins more often than not', async () => {
    const results = await Promise.all(
      [1, 2, 3, 4, 5].map(async (seed) => {
        const game = await plaza(seed)
        for (let step = 0; !game.end() && step < 5500; step++)
          game.hold(Math.floor(step / 20) % 3 === 0 ? [] : walk(game))
        return game.end()?.result
      }),
    )
    expect(results.filter((result) => result === 'won').length).toBeGreaterThanOrEqual(3)
    // Five whole games, which takes a busy computer a while.
  }, 30_000)
  test('the button starts a game against the computer', async () => {
    const game = await play(project)
    game.runtime.step(5)
    game.click(game.one('t_one'))
    expect([game.scene(), game.values().v_computer]).toEqual(['s_plaza', true])
  })
  test('the computer sells one scoop after another, and gets up again when it was hit', async () => {
    const game = await plaza()
    game.hold([], 60 * 60)
    expect(score(game, 't_blue')).toBeGreaterThan(5)
    const { x, y } = game.one('t_blue')
    put(game, 't_red', x - 80, 190)
    put(game, 't_blue', x, 190)
    game.hold(['i_red_right'], 2)
    game.hold(['i_red_sling'], 25)
    expect([game.one('t_blue').look, y > 0]).toEqual(['k_blue_splat', true])
    const lying = game.one('t_blue').x
    game.hold([], 180)
    expect(Math.abs(game.one('t_blue').x - lying)).toBeGreaterThan(20)
  })
  test('the computer slings at Red when Red is near and carries a scoop, and only then', async () => {
    const near = async (scoop: boolean) => {
      const game = await plaza()
      let hits = 0
      for (let step = 0; step < 60 * 30; step++) {
        put(game, 't_red', game.one('t_blue').x, game.one('t_blue').y > 190 ? 66 : 316)
        if (scoop && carrying(game) === 0 && step % 60 === 0) {
          const lying = game.all('t_scoop')[0]
          if (lying) put(game, 't_red', lying.x, lying.y)
        }
        game.hold([])
        if (game.one('t_red').look === 'k_red_splat') hits++
      }
      return hits
    }
    expect(await near(true)).toBeGreaterThan(60)
    expect(await near(false)).toBe(0)
  })
  test('the keys for Blue do nothing', async () => {
    const [left, alone] = [await plaza(), await plaza()]
    left.hold(['i_blue_left', 'i_blue_sling'], 60)
    alone.hold([], 60)
    expect(left.one('t_blue').x).toBe(alone.one('t_blue').x)
    expect(left.all('t_slush')).toEqual([])
  })
})

describe('two players', () => {
  test('the button starts a game in which Blue waits for a friend', async () => {
    const game = await friends()
    expect([game.scene(), game.values().v_computer]).toEqual(['s_plaza', false])
    const { x } = game.one('t_blue')
    game.hold([], 60)
    expect(game.one('t_blue').x).toBe(x)
    game.hold(['i_blue_left'], 30)
    expect(game.one('t_blue').x).toBeLessThan(x - 40)
  })
  test('Blue can win, and both can draw', async () => {
    const [game, still] = [await friends(), await friends()]
    for (let step = 0; !game.end() && step < 5500; step++) game.hold(walk(game, 't_blue'))
    expect(game.end()).toMatchObject({ result: 'won' })
    expect(game.end()?.words).toMatch(/^Blue wins, \d+ to 0!$/)
    still.hold([], 90 * 60 + 5)
    expect(still.end()).toMatchObject({ result: 'neither', words: 'A draw, 0 to 0!' })
  })
})

describe('the rules', () => {
  const carried = async () => {
    const game = await friends()
    const scoop = game.all('t_scoop')[0]!
    put(game, 't_red', scoop.x, scoop.y)
    game.hold([], 2)
    expect(carrying(game)).toBe(1)
    return game
  }
  test('only one scoop at a time, and it is seen in the hand', async () => {
    const game = await carried()
    const [mine, theirs] = game.all('t_hand')
    expect([mine?.visible, theirs?.visible]).toEqual([true, false])
    expect(Math.hypot(mine!.x - game.one('t_red').x, mine!.y - game.one('t_red').y)).toBeLessThan(25)
    const left = game.all('t_scoop')
    put(game, 't_red', left[0]!.x, left[0]!.y)
    game.hold([], 3)
    expect(game.all('t_scoop').length).toBe(left.length)
  })
  test('it counts at your own stand only', async () => {
    const game = await carried()
    put(game, 't_red', 596, 190)
    game.hold([], 3)
    expect([score(game), score(game, 't_blue'), carrying(game)]).toEqual([0, 0, 1])
    put(game, 't_red', 44, 190)
    game.hold([], 3)
    expect([score(game), carrying(game)]).toEqual([1, 0])
  })
  test('a golden one counts three, and looks golden', async () => {
    const game = await friends()
    for (let step = 0; step < 1300 && game.all('t_gold').length === 0; step++) game.hold([])
    const gold = game.one('t_gold')
    put(game, 't_red', gold.x, gold.y)
    game.hold([], 3)
    expect(carrying(game)).toBe(3)
    expect(game.all('t_hand')[0]?.look).toBe('k_hand_gold')
    put(game, 't_red', 44, 190)
    game.hold([], 3)
    expect(score(game)).toBe(3)
  })
  test('scoops come at the Spots, one at each', async () => {
    const game = await friends()
    const before = game.all('t_scoop').length
    game.hold([], 60 * 85)
    const places = (thing: string) => game.all(thing).map(({ x, y }) => `${x} ${y}`)
    expect(before).toBe(3)
    expect(places('t_scoop').length).toBeGreaterThan(5)
    expect(new Set(places('t_scoop')).size).toBe(places('t_scoop').length)
    expect(places('t_scoop').filter((place) => !places('t_spot').includes(place))).toEqual([])
  })
  test('a seller walks past a flower pot, and holds the scoop in front, whichever way it goes', async () => {
    const game = await carried()
    const pot = game.all('t_planter')[0]!
    put(game, 't_red', pot.x - 40, pot.y)
    game.hold(['i_red_right'], 40)
    expect(game.one('t_red').x).toBeGreaterThan(pot.x + 40)
    const ahead = () => {
      const [hand, red] = [game.all('t_hand')[0]!, game.one('t_red')]
      return [Math.round(hand.x - red.x), Math.round(hand.y - red.y)]
    }
    expect(ahead()).toEqual([15, 0])
    game.hold(['i_red_up'], 5)
    expect(ahead()).toEqual([0, -15])
  })
  test('slush makes the other seller dizzy: no steps, no scoop, and better after a while', async () => {
    const game = await carried()
    put(game, 't_red', 380, 190)
    put(game, 't_blue', 300, 190)
    game.hold(['i_blue_right'], 6)
    game.hold(['i_blue_sling'], 40)
    expect(game.one('t_red').look).toBe('k_red_splat')
    expect(game.one('t_blue').look).toBe('k_blue_walk')
    expect(carrying(game)).toBe(0)
    expect(game.all('t_splat').length).toBe(1)
    const { x } = game.one('t_red')
    game.hold(['i_red_right'], 20)
    expect(game.one('t_red').x).toBe(x)
    game.hold(['i_red_right'], 90)
    expect(game.one('t_red').x).toBeGreaterThan(x + 20)
    expect(game.one('t_red').look).toBe('k_red_walk')
  })
  test('slush that misses leaves a splat on a flower pot, which fades', async () => {
    const game = await friends()
    put(game, 't_red', 150, 128)
    game.hold(['i_red_right'], 3)
    game.hold(['i_red_sling'], 40)
    expect([game.all('t_slush').length, game.all('t_splat').length]).toEqual([0, 1])
    game.hold([], 200)
    expect(game.all('t_splat')).toEqual([])
  })
  test('nobody can sling all the time', async () => {
    const game = await friends()
    let most = 0
    for (let i = 0; i < 60; i++) {
      game.hold(i % 2 === 0 ? ['i_red_sling'] : [])
      most = Math.max(most, game.all('t_slush').length)
    }
    expect(most).toBe(1)
  })
  test('the pigeon comes later, and pecks whoever carries a scoop', async () => {
    const game = await friends()
    game.hold([], 39 * 60)
    expect(game.all('t_pigeon')).toEqual([])
    game.hold([], 2 * 60)
    const scoop = game.all('t_scoop')[0]!
    put(game, 't_pigeon', 600, 300)
    put(game, 't_red', scoop.x, scoop.y)
    game.hold([], 3)
    expect(carrying(game)).toBe(1)
    put(game, 't_pigeon', scoop.x, scoop.y)
    game.hold([], 3)
    expect(carrying(game)).toBe(0)
  })
  test('hedges keep the sellers clear of the words', async () => {
    const game = await friends()
    game.hold(['i_red_up', 'i_blue_down'], 200)
    expect(game.one('t_red').y - 26).toBeGreaterThan(40)
    expect(game.one('t_blue').y + 26).toBeLessThan(336)
  })
  test('legs go only while a seller goes', async () => {
    const game = await friends()
    game.hold(['i_red_right'], 5)
    expect([game.one('t_red').lookSpeed, game.one('t_blue').lookSpeed]).toEqual([100, 0])
    game.hold([], 30)
    expect(game.one('t_red').lookSpeed).toBe(0)
  })
})

test('a change that a child would make: golden scoops worth ten', async () => {
  const changed = structuredClone(project)
  changed.things.find(({ id }) => id === 't_gold')!.groupValues!.v_worth = 10
  expect(findings(changed)).toEqual([])
  const game = await play(changed, { sceneId: 's_plaza' })
  for (let step = 0; step < 1300 && game.all('t_gold').length === 0; step++) game.hold([])
  const gold = game.one('t_gold')
  put(game, 't_red', gold.x, gold.y)
  game.hold([], 3)
  expect(carrying(game)).toBe(10)
})
