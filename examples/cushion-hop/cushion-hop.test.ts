import { pictureMemory } from '@knockabout/runtime'
import { describe, expect, test } from 'vitest'
import { findings, type Game, play, rulesOf } from '../shared/testing.ts'
import { makeProject } from './project.ts'

const project = makeProject()
const GRASS = 296
const [RIGHT, JUMP, THROW] = ['i_right', 'i_jump', 'i_throw']
const meadow = () => play(project, { sceneId: 's_meadow' })
const pip = (game: Game) => game.one('t_pip')
const has = (game: Game, value: string) => Number(pip(game).values[value])
const put = (game: Game, thing: string, x: number, y: number) =>
  game.runtime.placeCopy(game.one(thing).serial, { x, y })
const awake = (game: Game) => game.all('t_puff').filter(({ traitsOn }) => traitsOn.includes('platformWalker'))
const tower = (game: Game) => game.all('t_cushion').filter(({ values }) => Number(values.v_place) > 0)
/** So many cushions on the head, and Pip on clear grass. */
async function withTower(many: number) {
  const game = await meadow()
  for (const { x } of game.all('t_cushion').slice(0, many)) {
    put(game, 't_pip', x, GRASS)
    game.hold([], 3)
  }
  put(game, 't_pip', 480, GRASS)
  game.hold([], 30)
  expect(has(game, 'v_tower')).toBe(many)
  return game
}
const jumps = (game: Game) => {
  const from = pip(game).y
  let top = from
  for (let step = 0; step < 90; step++) {
    game.hold([JUMP])
    top = Math.min(top, pip(game).y)
  }
  return from - top
}
/** Runs right, jumps over what is in the way, and rides the raft. */
function run(game: Game, state: { jump: number }) {
  const { x, y } = pip(game)
  const raft = game.one('t_raft').x
  if (x > 1735 && x < 2005 && state.jump === 0) {
    if (x < 1765) return raft < 1815 ? [RIGHT] : []
    if (raft < 1945) return x < raft - 5 ? [RIGHT] : x > raft + 15 ? ['i_left'] : []
    return [RIGHT]
  }
  const walls = [...game.all('t_fence'), ...game.all('t_hay')].filter((it) => it.x - x > 0 && it.x - x < 60)
  const puffs = awake(game).filter((it) => it.x - x > 0 && it.x - x < 70)
  const water = x > 855 && x < 880
  if (state.jump === 0 && y >= GRASS - 1 && (walls.length > 0 || puffs.length > 0 || water)) state.jump = 30
  if (state.jump > 0) {
    state.jump--
    return state.jump > 3 ? [RIGHT, JUMP] : [RIGHT]
  }
  return [RIGHT]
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
  test('there are as many berries as the score board says', async () => {
    expect((await meadow()).all('t_berry').length).toBe(20)
  })
})

describe('a whole game', () => {
  test('the button starts it', async () => {
    const game = await play(project)
    game.click(game.one('t_start'))
    expect(game.scene()).toBe('s_meadow')
  })
  test('who does nothing is safe, and nothing ends', async () => {
    const game = await meadow()
    game.hold([], 60 * 60)
    expect([has(game, 'v_hearts'), game.end()]).toEqual([3, null])
  })
  test('gets the first berry within ten seconds, and reaches the basket within a minute', async () => {
    const game = await meadow()
    const state = { jump: 0 }
    let first = 0
    let steps = 0
    for (; !game.end() && steps < 3600; steps++) {
      game.hold(run(game, state))
      if (first === 0 && has(game, 'v_berries') > 0) first = steps / 60
    }
    expect(first).toBeGreaterThan(0)
    expect(first).toBeLessThan(10)
    expect(`${game.end()?.result} at ${Math.round(pip(game).x / 100)}`).toBe('won at 30')
    expect(game.end()?.words).toBe(`Picnic time! You have ${has(game, 'v_berries')} of the 20 berries.`)
  })
  test('who only holds right is stopped by the first fence', async () => {
    const game = await meadow()
    game.hold([RIGHT], 600)
    expect(pip(game).x).toBeLessThan(350)
  })
})

describe('the tower', () => {
  test('each cushion makes the jump higher and the legs slower', async () => {
    const games = await Promise.all([0, 1, 2, 3].map(withTower))
    const heights = games.map(jumps)
    ;[72, 96, 120, 144].forEach((height, i) => {
      expect(Math.abs((heights[i] ?? 0) - height)).toBeLessThan(6)
    })
    const speeds = games.map((game) => {
      put(game, 't_pip', 460, GRASS)
      game.hold(['i_left'], 20)
      const from = pip(game).x
      game.hold(['i_left'], 6)
      return Math.round((from - pip(game).x) * 10)
    })
    expect(speeds).toEqual([170, 150, 130, 110])
  })
  test('it stands on the head, and goes along', async () => {
    const game = await withTower(3)
    game.hold([RIGHT], 10)
    const { x, y } = pip(game)
    const places = tower(game).map((it) => [Math.abs(it.x - x) < 4, Math.round(y - it.y)])
    expect(places).toEqual([
      ...[
        [true, 37],
        [true, 50],
        [true, 63],
      ],
    ])
  })
  test('there is no fourth', async () => {
    const game = await withTower(3)
    const loose = game.all('t_cushion').find(({ values }) => values.v_place === 0)
    put(game, 't_pip', loose?.x ?? 0, GRASS)
    game.hold([], 5)
    expect([has(game, 'v_tower'), tower(game).length]).toEqual([3, 3])
  })
  test('the hay needs two', async () => {
    const over = async (many: number) => {
      const game = await withTower(many)
      put(game, 't_pip', 2325, GRASS)
      game.hold([], 5)
      for (let i = 0; i < 4; i++) {
        game.hold([RIGHT, JUMP], 45)
        game.hold([RIGHT], 30)
      }
      return pip(game).x > 2410
    }
    expect(await Promise.all([0, 1, 2, 3].map(over))).toEqual([false, false, true, true])
  })
})

describe('throwing', () => {
  test('only the top one flies, the way Pip looks, and lies on the grass again', async () => {
    const game = await withTower(2)
    const loose = game.all('t_cushion').length
    game.hold(['i_left'], 3)
    game.hold([THROW], 2)
    expect([has(game, 'v_tower'), tower(game).length, game.all('t_thrown').length]).toEqual([1, 1, 1])
    expect(tower(game)[0]?.values.v_place).toBe(1)
    const from = pip(game).x
    game.hold([], 90)
    expect([game.all('t_thrown').length, game.all('t_cushion').length]).toEqual([0, loose])
    const lying = game.all('t_cushion').at(-1)
    expect(lying?.y).toBe(GRASS)
    expect(from - (lying?.x ?? 0)).toBeGreaterThan(60)
  })
  test('with no tower, nothing is thrown', async () => {
    const game = await withTower(0)
    game.hold([THROW], 3)
    expect([has(game, 'v_tower'), game.all('t_thrown').length]).toEqual([0, 0])
  })
  test('a Puff that is hit falls asleep, and is harmless', async () => {
    const game = await withTower(1)
    const puff = game.one('t_puff')
    put(game, 't_pip', puff.x - 90, GRASS)
    game.hold([RIGHT], 2)
    game.hold([THROW], 40)
    expect(awake(game).length).toBe(2)
    const sleeper = game.one('t_puff')
    expect([sleeper.look, game.all('t_thrown').length]).toEqual(['k_puff_asleep', 0])
    put(game, 't_pip', sleeper.x, GRASS)
    game.hold([], 60)
    expect(has(game, 'v_hearts')).toBe(3)
  })
  test('one that falls into the water comes back by the flag', async () => {
    const game = await withTower(1)
    const loose = game.all('t_cushion').length
    put(game, 't_pip', 840, GRASS)
    game.hold([RIGHT], 1)
    put(game, 't_pip', 800, GRASS)
    game.hold([THROW], 1)
    put(game, 't_thrown', 885, 344)
    game.hold([], 30)
    expect([game.all('t_thrown').length, game.all('t_cushion').length]).toEqual([0, loose])
    expect(game.all('t_cushion').at(-1)?.x).toBe(840)
  })
})

describe('trouble', () => {
  test('a Puff costs a heart, once, and three end the game', async () => {
    const game = await meadow()
    const bump = () => {
      const { x } = game.one('t_puff')
      put(game, 't_pip', x, GRASS)
      game.hold([], 2)
    }
    bump()
    expect([has(game, 'v_hearts'), pip(game).look]).toEqual([2, 'k_pip_hurt'])
    bump()
    expect(has(game, 'v_hearts')).toBe(2)
    for (const left of [1, 0]) {
      put(game, 't_pip', 480, GRASS)
      game.hold([], 100)
      bump()
      expect(has(game, 'v_hearts')).toBe(left)
    }
    expect(game.end()).toMatchObject({ result: 'lost', words: 'No hearts left. Poor Pip!' })
  })
  test('the water costs a heart, and leads back to the nearest flag', async () => {
    const game = await meadow()
    put(game, 't_pip', 1900, 250)
    // The raft is at the other side.
    game.hold([], 60)
    expect(has(game, 'v_hearts')).toBe(2)
    expect([Math.round(pip(game).x), Math.round(pip(game).y)]).toEqual([1720, GRASS])
  })
  test('the Puffs stay between their fences', async () => {
    const game = await meadow()
    const places = game.all('t_puff').map(() => new Set<number>())
    for (let i = 0; i < 120; i++) {
      game.hold([], 30)
      game.all('t_puff').forEach((puff, n) => {
        places[n]?.add(puff.x)
      })
    }
    const range = places.map((xs) => [Math.min(...xs), Math.max(...xs)] as const)
    for (const [i, [from, to]] of (
      [
        [1150, 1420],
        [2570, 2900],
        [2570, 2900],
      ] as const
    ).entries())
      expect((range[i]?.[0] ?? 0) > from && (range[i]?.[1] ?? 9999) < to).toBe(true)
  })
})

test('Pip stands, walks and jumps', async () => {
  const game = await withTower(0)
  const looks = [pip(game).look]
  game.hold(['i_left'], 5)
  looks.push(pip(game).look)
  game.hold([JUMP], 8)
  looks.push(pip(game).look)
  expect(looks).toEqual(['k_pip_stand', 'k_pip_walk', 'k_pip_jump'])
})
