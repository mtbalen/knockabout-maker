import { pictureMemory } from '@knockabout/runtime'
import { describe, expect, test } from 'vitest'
import { findings, type Game, nearest, play, rulesOf } from '../shared/testing.ts'
import { makeProject } from './project.ts'

const project = makeProject()
const PAWS = ['i_left', 'i_right', 'i_up', 'i_down'] as const
const SOCKS = ['t_red', 't_teal', 't_gold', 't_shy']
const BASKET: Record<string, string> = {
  ...{ t_red: 't_red_basket', t_shy: 't_red_basket' },
  ...{ t_teal: 't_teal_basket', t_gold: 't_gold_basket' },
}
const room = (seed = 1) => play(project, { seed, sceneId: 's_room' })
const socks = (game: Game) => SOCKS.flatMap((thing) => game.all(thing))
const held = (game: Game) => socks(game).filter(({ values }) => values.v_held)
const put = (game: Game, thing: string, x: number, y: number) =>
  game.runtime.placeCopy(game.one(thing).serial, { x, y })
/** Out of the way: the wool and the vacuum cleaner. */
const calm = (without: string[]) => {
  const copy = makeProject()
  const scene = copy.scenes[1]
  if (scene) scene.copies = scene.copies.filter(({ thing }) => !without.includes(thing))
  return play(copy, { sceneId: 's_room' })
}
/** Fetch the nearest sock, and bring it to its basket. */
function sort(game: Game) {
  const cat = game.one('t_cat')
  const [mine] = held(game)
  const to = mine ? game.one(BASKET[mine.thing] ?? '') : nearest(cat, socks(game))
  return to ? game.towards(cat, to, PAWS) : []
}
/** The cat and one sock at the same place, and one step later the cat has it. */
async function carrying(thing: string, from?: Game) {
  const game = from ?? (await calm(['t_yarn', 't_vacuum']))
  const { x, y } = game.one(thing)
  put(game, 't_cat', x, y)
  game.hold([], 2)
  expect(held(game).map((sock) => sock.thing)).toEqual([thing])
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

describe('a whole game', () => {
  test('the button starts it, with twelve socks and 90 seconds', async () => {
    const game = await play(project)
    game.click(game.one('t_start'))
    expect(game.scene()).toBe('s_room')
    expect([socks(game).length, game.end()]).toEqual([12, null])
    game.hold([], 89 * 60)
    expect(game.end()).toBe(null)
  })
  test('who does nothing loses, and hears how many are left', async () => {
    const game = await room()
    game.hold([], 74 * 60)
    expect(game.ran('r_hurry')).toBe(false)
    game.hold([], 3 * 60)
    expect(game.ran('r_hurry')).toBe(true)
    game.hold([], 14 * 60)
    expect(game.end()).toMatchObject({ result: 'lost', words: 'The truck has gone. Socks left: 12' })
  })
  test('sorts the first sock within ten seconds, and all twelve in time', async () => {
    const game = await room()
    let first = 0
    for (let step = 1; !game.end() && step < 5500; step++) {
      game.hold(sort(game))
      if (first === 0 && socks(game).length < 12) first = step / 60
    }
    expect(first).toBeGreaterThan(0)
    expect(first).toBeLessThan(10)
    expect(game.end()).toMatchObject({ result: 'won' })
    expect(game.end()?.words).toMatch(/^All sorted, with \d+ seconds to spare!$/)
  })
  test('who dawdles a third of the time still wins', async () => {
    for (const seed of [1, 2, 3, 4, 5]) {
      const game = await room(seed)
      for (let step = 0; !game.end() && step < 5500; step++)
        game.hold(Math.floor(step / 20) % 3 === 0 ? [] : sort(game))
      expect(game.end()?.result, `seed ${seed}`).toBe('won')
    }
    // Five whole games, which takes a busy computer a while.
  }, 30_000)
})

describe('the rules', () => {
  test('one sock at a time, and it goes where the cat goes', async () => {
    const game = await carrying('t_gold')
    const { x, y } = game.one('t_teal')
    put(game, 't_cat', x, y)
    game.hold([], 5)
    expect(held(game).map(({ thing }) => thing)).toEqual(['t_gold'])
    put(game, 't_cat', 320, 225)
    game.hold(['i_left'], 10)
    const [sock, cat] = [held(game)[0], game.one('t_cat')]
    expect(Math.round((sock?.x ?? 0) - cat.x)).toBe(-24)
    game.hold(['i_up'], 10)
    expect(Math.round((held(game)[0]?.y ?? 0) - game.one('t_cat').y)).toBe(10)
  })
  test.each(Object.entries(BASKET))('%s belongs in %s, and in no other', async (sock, basket) => {
    const game = await carrying(sock)
    for (const other of ['t_red_basket', 't_teal_basket', 't_gold_basket'].filter((id) => id !== basket)) {
      const { x, y } = game.one(other)
      put(game, 't_cat', x, y + 60)
      game.hold([], 2)
      put(game, 't_cat', x, y)
      game.hold([], 3)
      expect([held(game).length, socks(game).length, game.ran('r_wrong')]).toEqual([1, 12, true])
    }
    const { x, y } = game.one(basket)
    put(game, 't_cat', x, y)
    game.hold([], 3)
    expect([held(game).length, socks(game).length, game.one(basket).values.v_filled]).toEqual([0, 11, 1])
    await carrying('t_teal', game)
  })
  test('a basket shows how full it is', async () => {
    const game = await calm(['t_yarn', 't_vacuum'])
    const looks = []
    for (let i = 0; i < 4; i++) {
      await carrying('t_gold', game)
      const { x, y } = game.one('t_gold_basket')
      put(game, 't_cat', x, y)
      game.hold([], 3)
      looks.push(game.one('t_gold_basket').look)
    }
    expect(looks).toEqual([
      ...['k_basket_gold', 'k_basket_gold_half', 'k_basket_gold_half', 'k_basket_gold_full'],
    ])
    expect(game.one('t_red_basket').look).toBe('k_basket_red')
  })
  test('a shy sock runs away, stays in the room, can be caught, and runs again when it falls', async () => {
    const game = await calm(['t_vacuum'])
    put(game, 't_yarn', 600, 300)
    const shy = game.one('t_shy')
    put(game, 't_cat', shy.x - 60, shy.y)
    game.hold([], 40)
    expect(game.one('t_shy').x).toBeGreaterThan(shy.x + 15)
    for (let step = 0; held(game).length === 0 && step < 600; step++)
      game.hold(game.towards(game.one('t_cat'), game.one('t_shy'), PAWS))
    expect(held(game).length).toBe(1)
    const { x, y } = game.one('t_cat')
    put(game, 't_yarn', x, y)
    game.hold([], 2)
    expect(held(game)).toEqual([])
    const fell = game.one('t_shy')
    game.hold([], 30)
    const now = game.one('t_shy')
    expect(Math.hypot(now.x - fell.x, now.y - fell.y)).toBeGreaterThan(10)
    game.hold([], 600)
    for (const sock of game.all('t_shy')) {
      expect(sock.x > 8 && sock.x < 632).toBe(true)
      expect(sock.y > 72 && sock.y < 330).toBe(true)
    }
  })
  test('the ball of wool knocks it out of the paws, for a moment', async () => {
    const game = await carrying('t_gold', await calm(['t_vacuum']))
    const { x, y } = game.one('t_cat')
    put(game, 't_yarn', x, y)
    game.hold([], 2)
    expect([held(game).length, socks(game).length]).toEqual([0, 12])
    game.hold([], 30)
    expect(held(game).length).toBe(0)
    put(game, 't_yarn', 600, 300)
    const sock = game.one('t_gold')
    put(game, 't_cat', sock.x, sock.y)
    game.hold([], 30)
    expect(held(game).length).toBe(1)
  })
  test('the vacuum cleaner sends a loose sock to the washing machine, not one in the paws', async () => {
    const game = await calm(['t_yarn', 't_cat'])
    game.hold([], 60 * 5)
    const washer = game.one('t_washer')
    expect(socks(game).length).toBe(12)
    expect(socks(game).some(({ x, y }) => x === washer.x + 45 && y === washer.y)).toBe(true)
    const other = await carrying('t_gold', await calm(['t_yarn']))
    const { x, y } = other.one('t_vacuum')
    put(other, 't_cat', x + 60, y)
    other.hold([], 60)
    expect(held(other).length).toBe(1)
  })
  test('in the sun the cat is slow, and shuts its eyes; out of it, it is quick again', async () => {
    const game = await calm(['t_yarn', 't_vacuum'])
    const pace = (control: string) => {
      game.hold([control], 10)
      const from = game.one('t_cat').x
      game.hold([control], 6)
      return Math.abs(game.one('t_cat').x - from)
    }
    const quick = pace('i_right')
    const { x, y } = game.one('t_sun')
    put(game, 't_cat', x - 20, y)
    game.hold([], 30)
    expect(game.one('t_cat').look).toBe('k_cat_sleepy')
    expect(pace('i_right')).toBeLessThan(quick / 2)
    put(game, 't_cat', 320, 225)
    game.hold([], 5)
    expect(pace('i_right')).toBeCloseTo(quick)
    expect(game.one('t_cat').look).toBe('k_cat_walk')
    game.hold([], 60)
    expect(game.one('t_cat').look).toBe('k_cat_sit')
  })
  test('the cat stays in the room, clear of the score board', async () => {
    const game = await calm(['t_yarn', 't_vacuum'])
    for (const way of PAWS) game.hold([way], 300)
    game.hold(['i_left', 'i_up'], 400)
    const { x, y } = game.one('t_cat')
    expect([x > 15, y > 78]).toEqual([true, true])
  })
})
