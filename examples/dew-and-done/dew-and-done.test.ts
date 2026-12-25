import { pictureMemory } from '@knockabout/runtime'
import { describe, expect, test } from 'vitest'
import { findings, type Game, nearest, play, rulesOf } from '../shared/testing.ts'
import { makeProject } from './project.ts'

const project = makeProject()
const PLANTS = ['t_flower', 't_mushroom', 't_moon']
type Point = { x: number; y: number }
const garden = (seed = 1) => play(project, { seed, sceneId: 's_garden' })
/** The garden without the tortoise, so that nothing comes in the way. */
function calm() {
  const copy = makeProject()
  const scene = copy.scenes[1]
  if (scene) scene.copies = scene.copies.filter(({ thing }) => thing !== 't_tortoise')
  return play(copy, { sceneId: 's_garden' })
}
const frog = (game: Game) => game.one('t_frog')
const dew = (game: Game) => frog(game).values.v_dew
const plants = (game: Game) => PLANTS.flatMap((thing) => game.all(thing))
const thirsty = (game: Game) => plants(game).filter(({ values }) => Number(values.v_needs) > 0)
const needed = (game: Game) => plants(game).reduce((all, { values }) => all + Number(values.v_needs), 0)
const put = (game: Game, { x, y }: Point) => game.runtime.placeCopy(frog(game).serial, { x, y })
/** The arrows that lead there: the nearest of the eight ways on the screen, where the ground lies on its corner. */
function walk(game: Game, to: Point): string[] {
  const { x, y } = frog(game)
  const [right, down] = [to.x - x - (to.y - y), to.x - x + (to.y - y)]
  if (Math.hypot(right, down) < 6) return []
  const eighth = Math.round(Math.atan2(down, right) / (Math.PI / 4))
  const [dx, dy] = [Math.cos((eighth * Math.PI) / 4), Math.sin((eighth * Math.PI) / 4)]
  return [
    ...(dx < -0.1 ? ['i_left'] : dx > 0.1 ? ['i_right'] : []),
    ...(dy < -0.1 ? ['i_up'] : dy > 0.1 ? ['i_down'] : []),
  ]
}
const STEP = { x: 12.5 * 32, y: 3.5 * 32 }

/** Dew from the barrel, then to the nearest thirsty plant. Hops up stones, and over the tortoise. */
function tend(game: Game) {
  const pip = frog(game)
  const plant = nearest(pip, thirsty(game))
  if (!dew(game) || !plant) return walk(game, game.one('t_barrel'))
  // The Moonflower stands on two stones, and so the way there is over the step beside it.
  const onStep = pip.height >= 30 && Math.hypot(pip.x - STEP.x, pip.y - STEP.y) < 30
  const viaStep = plant.thing === 't_moon' && !onStep
  const to = viaStep ? STEP : plant
  const far = Math.hypot(pip.x - to.x, pip.y - to.y)
  const tortoise = game.one('t_tortoise')
  const over = Math.hypot(pip.x - tortoise.x, pip.y - tortoise.y) < 42
  const up = (viaStep ? 32 : plant.height) > pip.height && far < 50
  // One press for each hop.
  const lands = pip.height % 32 === 0
  return [...walk(game, to), ...((over || up) && lands ? ['i_hop'] : [])]
}
/** Moss with a drop, away from everything. */
async function withDew(from?: Game) {
  const game = from ?? (await calm())
  const { x, y } = game.one('t_barrel')
  put(game, { x: x - 30, y })
  game.hold([], 40)
  game.hold(['i_right', 'i_down'], 10)
  expect(dew(game)).toBe(true)
  put(game, { x: 250, y: 110 })
  game.hold([], 20)
  return game
}
const give = (game: Game, { x, y }: Point) => {
  put(game, { x, y })
  game.hold([], 3)
}

describe('the project', () => {
  test('has nothing the maker would complain of, and few rules, each with words of its own', () => {
    expect(findings(project)).toEqual([])
    const rules = rulesOf(project)
    expect(rules.length).toBeLessThan(20)
    expect(rules.filter(({ note }) => !note)).toEqual([])
    for (const { id } of project.scenes) expect(pictureMemory(project, id)).toBeLessThan(64)
  })
  test('everything in it is ours, and free', () => {
    for (const { author, licence } of project.assets)
      expect([author, licence]).toEqual(['Knockabout contributors', 'CC0-1.0'])
  })
})

describe('a whole game', () => {
  test('the button starts it, with twelve drops to bring and 90 seconds', async () => {
    const game = await play(project)
    game.click(game.one('t_start'))
    expect(game.scene()).toBe('s_garden')
    expect([needed(game), game.one('t_drop').visible, game.end()]).toEqual([12, false, null])
    game.hold([], 89 * 60)
    expect(game.end()).toBe(null)
  })
  test('who does nothing loses, and hears how many drops are left', async () => {
    const game = await garden()
    game.hold([], 74 * 60)
    expect(game.ran('r_hurry')).toBe(false)
    game.hold([], 3 * 60)
    expect(game.ran('r_hurry')).toBe(true)
    game.hold([], 14 * 60)
    expect(game.end()).toMatchObject({
      result: 'lost',
      words: 'The sun is high. Drops still needed: 12',
    })
  })
  test('waters the first plant within ten seconds, and all of them in time', async () => {
    const game = await garden()
    let first = 0
    for (let step = 1; !game.end() && step < 5500; step++) {
      game.hold(tend(game))
      if (first === 0 && needed(game) < 12) first = step / 60
    }
    expect(first).toBeGreaterThan(0)
    expect(first).toBeLessThan(10)
    expect(game.end()).toMatchObject({ result: 'won' })
    expect(game.end()?.words).toMatch(/^The garden is awake, with \d+ seconds to spare!$/)
  })
  test('who dawdles a third of the time still wins', async () => {
    for (const every of [15, 20, 25, 30, 35]) {
      const game = await garden()
      for (let step = 0; !game.end() && step < 5500; step++)
        game.hold(Math.floor(step / every) % 3 === 0 ? [] : tend(game))
      expect(game.end()?.result, `every ${every}`).toBe('won')
    }
    // Five whole games, which takes a busy computer a while.
  }, 30_000)
})

describe('the rules', () => {
  test('one drop at a time, and it goes where Moss goes, up in the air too', async () => {
    const game = await withDew()
    game.hold(['i_right'], 20)
    game.hold(['i_right', 'i_hop'], 8)
    const [drop, pip] = [game.one('t_drop'), frog(game)]
    expect(drop.visible).toBe(true)
    expect(pip.height).toBeGreaterThan(10)
    expect(Math.hypot(drop.x - pip.x, drop.y - pip.y)).toBeLessThan(4)
    expect(Math.abs(drop.height - pip.height)).toBeLessThan(6)
    expect(game.all('t_drop').length).toBe(1)
  })
  test.each([
    ['t_flower', 'k_plant_happy'],
    ['t_mushroom', 'k_shroom_happy'],
  ])('%s needs one drop, and then no more', async (thing, happy) => {
    const game = await withDew()
    const plant = game.all(thing).find(({ height }) => height === 0)
    if (!plant) throw new Error('None on the ground.')
    const now = () => game.all(thing).find(({ serial }) => serial === plant.serial)
    give(game, plant)
    expect([now()?.look, now()?.values.v_needs, dew(game)]).toEqual([happy, 0, false])
    expect([game.one('t_drop').visible, needed(game)]).toEqual([false, 11])
    expect(game.all(thing).filter(({ look }) => look === happy).length).toBe(1)
    await withDew(game)
    give(game, plant)
    expect([dew(game), needed(game)]).toEqual([true, 11])
  })
  test('without dew nothing happens', async () => {
    const game = await calm()
    for (const plant of plants(game)) give(game, plant)
    expect(needed(game)).toBe(12)
  })
  test('the Moonflower opens in two steps, and is reached by two hops', async () => {
    const game = await withDew()
    const looks = [game.one('t_moon').look]
    for (let i = 0; i < 2; i++) {
      await withDew(game)
      put(game, { x: STEP.x, y: STEP.y + 40 })
      game.hold([], 3)
      expect(frog(game).height).toBe(0)
      for (let hop = 0; hop < 2; hop++) {
        game.hold(['i_right', 'i_up', 'i_hop'], 16)
        game.hold([], 30)
      }
      looks.push(game.one('t_moon').look)
    }
    expect(looks).toEqual(['k_moon_thirsty', 'k_moon_half', 'k_moon_done'])
  })
  test('a plant up on a stone gets nothing from below', async () => {
    const game = await withDew()
    const high = game.all('t_flower').find(({ height }) => height === 32)
    if (!high) throw new Error('None on a stone.')
    put(game, { x: high.x, y: high.y + 27 })
    game.hold(['i_right', 'i_up'], 60)
    expect([dew(game), needed(game), frog(game).height]).toEqual([true, 12, 0])
  })
  test('the tortoise drinks the dew, but not from someone who hops over it', async () => {
    const game = await garden()
    await withDew(game)
    const under = game.one('t_tortoise')
    put(game, { x: under.x, y: under.y + 40 })
    expect(dew(game)).toBe(true)
    game.hold(['i_right', 'i_up', 'i_hop'], 45)
    expect([dew(game), frog(game).y < game.one('t_tortoise').y]).toEqual([true, true])
    const { x, y } = game.one('t_tortoise')
    give(game, { x, y })
    expect([dew(game), game.one('t_drop').visible, needed(game)]).toEqual([false, false, 12])
  })
  test('the tortoise goes round and round, clear of the stones and the barrel', async () => {
    const game = await garden()
    const home = game.one('t_tortoise')
    const been = new Set<string>()
    for (let step = 0; step < 1500; step += 10) {
      game.hold([], 10)
      const { x, y } = game.one('t_tortoise')
      been.add(`${Math.round((x - home.x) / 40)},${Math.round((y - home.y) / 40)}`)
    }
    expect(been.has('5,4') && been.has('5,0') && been.has('0,4')).toBe(true)
  })
  test('nobody hops out of the garden', async () => {
    const game = await calm()
    for (const way of [['i_left'], ['i_right'], ['i_up'], ['i_down']]) {
      put(game, { x: 250, y: 150 })
      for (let i = 0; i < 12; i++) {
        game.hold([...way, 'i_hop'], 20)
        game.hold(way, 20)
      }
      const { x, y } = frog(game)
      expect([x > 36 && x < 476, y > 36 && y < 412], way[0]).toEqual([true, true])
    }
  })
  test('legs go while Moss goes, and rest when Moss does', async () => {
    const game = await calm()
    game.hold(['i_left'], 5)
    expect(frog(game).look).toBe('k_frog_walk')
    game.hold([], 60)
    expect(frog(game).look).toBe('k_frog_sit')
  })
})
