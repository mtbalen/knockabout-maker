import { pictureMemory } from '@knockabout/runtime'
import { describe, expect, test } from 'vitest'
import { findings, rulesOf } from '../shared/testing.ts'
import * as part from './player.ts'
import { makeProject } from './project.ts'

const project = makeProject()
type Saved = Record<string, number | string | boolean>
const END = { 1: 'Juno’s shift', 2: 'The second name', 3: 'The whole rota' }

/** Every line and every choice of the game. */
const actions = rulesOf(project).flatMap((rule) => rule.do) as unknown as {
  act: string
  with: Record<string, unknown>
}[]
const lines = actions
  .filter(({ act }) => act === 'speech.say' || act === 'speech.ask')
  .map((action) => action.with)

describe('the project', () => {
  test('has nothing the maker would complain of, and every rule has words of its own', () => {
    expect(findings(project)).toEqual([])
    expect(rulesOf(project).filter(({ note }) => !note)).toEqual([])
    for (const { id } of project.scenes) expect(pictureMemory(project, id)).toBeLessThan(100)
  })
  test('everything in it is free, and says whose it is', () => {
    for (const { author, licence, name } of project.assets)
      expect([author !== '', licence], name).toEqual([true, 'CC0-1.0'])
  })
  test('no line is longer than two on a phone held sideways, and no choice longer than one', () => {
    for (const { text, choice1, choice2, choice3 } of lines) {
      expect(String(text).length, String(text)).toBeLessThanOrEqual(84)
      for (const choice of [choice1, choice2, choice3])
        expect(String(choice ?? '').length, String(choice)).toBeLessThanOrEqual(38)
    }
  })
  test('while somebody speaks the world goes on, but not among the Murks', () => {
    for (const { freeze, text } of lines)
      expect(freeze, String(text)).toBe(
        /Three pegs|waiting for somebody/.test(String(text)) ? 'sceneWaits' : 'sceneCarriesOn',
      )
  })
})

describe('the whole story', () => {
  // Each answer at least once, with each ending, talking to everybody and to nobody more than needed.
  const tales: part.Tale[] = [
    part.PLAIN,
    { ...part.PLAIN, ending: 2 },
    { ...part.PLAIN, ending: 3 },
    {
      ...{ bram: 'Somebody with', orla: ["I'm mostly", 'Leave it'], loaf: 'What if', ansel: 'Are you' },
      ...{ ending: 2, chat: true },
    },
    {
      ...{ bram: 'Somebody hungry', orla: ["I'm mostly", 'Why no'], loaf: 'What if', ansel: 'I brought' },
      ...{ ending: 3, chat: true },
    },
    {
      ...{ bram: 'Somebody with', orla: ['The thief', 'Leave it'], loaf: 'Is it', ansel: 'I brought' },
      ...{ ending: 1, chat: true },
    },
  ]
  test.each(tales)(
    '$ending: $bram, $orla, $loaf, $ansel, $chat',
    async (tale) => {
      const player = await part.wholeTale(project, tale)
      expect(player.value('seen')).toBe(String(tale.ending))
      expect(player.game.scene()).toBe('s_morning')
      expect(player.game.one('t_end_card').visible).toBe(true)
      expect(player.said.at(-1)).toBe('Bram, pleased: Nine loaves gone. Nine coins in the flour bin.')
      expect(END[tale.ending]).toBeTruthy()
    },
    60_000,
  )

  test('after an ending the last choice can be made again, until all three have been seen', async () => {
    const player = await part.wholeTale(project, { ...part.PLAIN, ending: 3 })
    for (const ending of [2, 1] as const) {
      player.press('choice')
      player.until('s_room')
      expect(player.value('chapter')).toBe(5)
      part.onward(player, { ...part.PLAIN, ending })
    }
    expect(player.value('seen')).toBe('321')
    player.hold([], 30)
    player.press('home')
    expect(player.game.scene()).toBe('s_title')
    expect(player.game.one('t_choice').visible).toBe(true)
  }, 60_000)
})

test('with nothing but a pointer, the whole story to each ending', async () => {
  for (const ending of [1, 2, 3] as const) {
    const player = await part.wholeTale(
      project,
      { ...part.PLAIN, ending, chat: ending === 3 },
      { hand: 'pointer' },
    )
    expect(player.value('seen')).toBe(String(ending))
  }
}, 120_000)

describe('no way to be stuck', () => {
  test('from every state that was ever saved, Continue leads to each ending', async () => {
    const states = new Map<string, Saved>()
    for (const [ending, chat] of [
      [1, false],
      [2, true],
      [3, false],
    ] as const) {
      const player = await part.newPlayer(project)
      const { runtime } = player.game
      runtime.on('savedValuesChanged', (saved) => states.set(JSON.stringify(saved), { ...saved } as Saved))
      const tale = { ...part.PLAIN, ending, chat }
      part.village(player, tale)
      part.cellar(player)
      part.room(player, tale)
      part.ending(player, tale)
    }
    expect(states.size).toBeGreaterThan(30)
    let i = 0
    for (const saved of states.values()) {
      const player = await part.newPlayer(project, { saved })
      const ending = ((i++ % 3) + 1) as 1 | 2 | 3
      part.onward(player, { ...part.PLAIN, ending })
      // Whoever has chosen has chosen.
      const chosen = saved.v_where === 'morning' ? saved.v_ending : saved.v_chapter === 6 ? 2 : ending
      expect(String(player.value('seen')), JSON.stringify(saved)).toContain(String(chosen))
    }
  }, 300_000)

  test('whatever somebody presses for two minutes, the story can still be told', async () => {
    for (let seed = 1; seed <= 8; seed++) {
      const player = await part.newPlayer(project, { seed })
      player.press('new')
      let random = seed * 7919
      const next = (below: number) => {
        random = (random * 1103515245 + 12345) % 2147483648
        return Math.floor((random / 2147483648) * below)
      }
      const keys = ['i_left', 'i_right', 'i_up', 'i_down', 'i_talk', 'i_swing']
      for (let i = 0; i < 360; i++)
        player.hold([keys[next(6)] as string, ...(next(3) ? [] : ['i_talk'])], 5 + next(30))
      const ending = ((seed % 3) + 1) as 1 | 2 | 3
      part.onward(player, { ...part.PLAIN, ending })
      expect(player.value('seen')).toContain(String(ending))
    }
  }, 300_000)
})

describe('a way does not take Juno back at once', () => {
  /** Where Juno sets out, what to hold to get to the way, and where that leads. */
  const WAYS = [
    ['up the cellar stairs', 's_cellar', { v_chapter: 5, v_arrive: 'stairs' }, 'i_up', 's_village'],
    ['up them with Crust still below', 's_cellar', { v_chapter: 3, v_arrive: 'stairs' }, 'i_up', 's_village'],
    ['down the steps', 's_village', { v_chapter: 3, v_arrive: 'steps' }, 'i_up', 's_cellar'],
    [
      'down them, once the gate is open',
      's_village',
      { v_chapter: 5, v_arrive: 'steps' },
      'i_up',
      's_cellar',
    ],
    ['through the gate', 's_cellar', { v_chapter: 5, v_arrive: 'gate' }, 'i_up', 's_room'],
    ['out of the room', 's_room', { v_chapter: 5, v_arrive: 'door' }, 'i_down', 's_cellar'],
  ] as const
  const AROUND = [0, 45, 90, 135, 180, 225, 270, 315].map((degrees) => {
    const [x, y] = [Math.cos((degrees * Math.PI) / 180), Math.sin((degrees * Math.PI) / 180)]
    return {
      ...{ degrees, x, y },
      keys: [
        ...(x > 0.1 ? ['i_right'] : x < -0.1 ? ['i_left'] : []),
        ...(y > 0.1 ? ['i_down'] : y < -0.1 ? ['i_up'] : []),
      ],
    }
  })
  type Way = (typeof AROUND)[number]
  const HANDS = {
    keys: (player: part.Player, { keys }: Way) => player.hold(keys),
    'the stick': ({ game }: part.Player, { x, y }: Way) =>
      game.runtime.step(1, { axes: [Math.round(x * 127), Math.round(y * 127), 0, 0] }),
    'the pointer': (player: part.Player, { x, y }: Way) =>
      player.touch({ x: player.juno().x + x * 90, y: player.juno().y - 12 + y * 90 }, 'down'),
  }
  for (const [name, sceneId, values, control, to] of WAYS)
    for (const [hand, holds] of Object.entries(HANDS))
      test(`${name}, with any direction still held by ${hand}`, async () => {
        for (const way of AROUND) {
          const saved = { v_where: sceneId.slice(2), v_gears: '123', v_flies: 0, ...values }
          const player = await part.newPlayer(project, { saved, sceneId })
          const { game, hold, until } = player
          hold([], 20)
          for (let i = 0; i < 120 && game.scene() === sceneId; i++) {
            if (hand === 'keys') hold([control])
            else holds(player, AROUND.find(({ keys }) => keys.join() === control) as Way)
          }
          expect(game.scene(), `${way.degrees} degrees`).toBe(to)
          for (let i = 0; i < 240; i++) {
            holds(player, way)
            expect(game.scene(), `${way.degrees} degrees, ${i} steps after coming in`).toBe(to)
          }
          if (hand === 'the pointer') player.touch(player.juno(), 'up')
          // And it is open to whoever wants to go back: let go, step away, and turn round.
          const [marker] = game
            .all('t_marker')
            .filter(({ values }) => values.v_place === player.value('arrive'))
          if (!marker || to === 's_cellar') continue
          game.runtime.placeCopy(player.juno().serial, { x: marker.x, y: marker.y })
          hold([], 10)
          const back = to === 's_room' ? 'i_down' : 'i_up'
          for (let i = 0; i < 150 && game.scene() === to; i++) hold([back])
          expect(game.scene(), 'and back again').not.toBe(to)
          until('s_cellar')
        }
      }, 120_000)
  test('nor does it need the hands off: turning round far enough is enough', async () => {
    const saved = { v_chapter: 5, v_where: 'village', v_arrive: 'steps', v_gears: '123' }
    const player = await part.newPlayer(project, { saved, sceneId: 's_village' })
    // Never all let go: one key goes down before the other comes up.
    for (const [keys, steps] of [
      [['i_up'], 90],
      [['i_up', 'i_down'], 4],
      [['i_down'], 80],
      [['i_down', 'i_up'], 4],
      [['i_up'], 120],
    ] as const)
      player.hold([...keys], steps)
    player.until('s_cellar')
  })
})

test('at the start Talk beside Bram is for Bram, though Crust is there too', async () => {
  const player = await part.newPlayer(project)
  player.press('new')
  player.until('s_village')
  player.hold([], 90)
  player.meet('bram', 'Somebody hungry')
  expect(player.value('bram')).toBe(1)
})

test('the lantern swings for a press at any moment of the first two seconds', async () => {
  for (let wait = 0; wait <= 120; wait += 4) {
    const player = await part.newPlayer(project)
    player.press('new')
    for (let i = 0; i < 200 && player.game.scene() !== 's_village'; i++) player.hold([])
    player.hold([], wait)
    expect(player.game.ran('r_swing')).toBe(false)
    player.hold(['i_swing'], 3)
    player.hold([], 24)
    expect(player.game.ran('r_swing'), `${wait} steps in`).toBe(true)
  }
}, 60_000)

describe('after an ending', () => {
  test.each([1, 2, 3] as const)(
    'morning %i: a walk by day, and back to the last choice',
    async (ending) => {
      const player = await part.wholeTale(project, { ...part.PLAIN, ending })
      const { game, said, hold, press, until, meet, value, talk } = player
      press('round')
      until('s_village')
      hold([], 60)
      said.length = 0
      const about = ['ansel', 'pip', 'dot', 'wilf', 'signpost', 'notice_board', 'bell', 'bin', 'dog']
      if (ending !== 2) about.push('orla')
      else expect(game.all('t_orla')).toHaveLength(0)
      for (const who of about) for (let i = 0; i < 2; i++) meet(who)
      expect(said.length).toBe(2 * about.length)
      meet('bram')
      meet('bram', 'No. Just')
      expect(value('seen')).toBe(String(ending))
      player.walk({ x: 704, y: 452 }, { near: 8 })
      for (let i = 0; i < 60 && !player.speech(); i++) hold(['i_up'])
      talk('The last')
      until('s_room')
      expect(value('chapter')).toBe(5)
      part.onward(player, { ...part.PLAIN, ending: ((ending % 3) + 1) as 1 | 2 | 3 })
      expect(String(value('seen'))).toHaveLength(2)
    },
    60_000,
  )
  test('a page that is closed by day offers the last choice', async () => {
    const saved = { v_chapter: 7, v_ending: 1, v_seen: '1', v_where: 'village', v_arrive: 'bakery' }
    const player = await part.newPlayer(project, { saved })
    player.hold([], 20)
    expect(player.game.one('t_choice').visible).toBe(true)
  })
})

describe('Murks', () => {
  test('light makes one small, light again puts it out for good', async () => {
    const saved = { v_chapter: 3, v_where: 'cellar', v_arrive: 'room 2', v_gears: '1' }
    const player = await part.newPlayer(project, { saved, sceneId: 's_cellar' })
    const { game, hold, juno } = player
    hold([], 100)
    const near = () =>
      game
        .all('t_murk')
        .sort(
          (a, b) => Math.hypot(a.x - juno().x, a.y - juno().y) - Math.hypot(b.x - juno().x, b.y - juno().y),
        )[0]!
    const which = near().values.v_murk_number
    const swingAt = () => {
      const { x, y } = near()
      game.runtime.placeCopy(juno().serial, { x: x + 40, y })
      hold([], 2)
      hold(['i_swing'], 2)
      hold([], 6)
    }
    swingAt()
    expect(near().look).toBe('k_murk_scared')
    hold([], 50)
    swingAt()
    expect(game.all('t_murk').some(({ values }) => values.v_murk_number === which)).toBe(false)
    expect(player.value('out')).toBe(String(which))
    const again = await part.newPlayer(project, {
      saved: { ...saved, v_out: String(which) },
      sceneId: 's_cellar',
    })
    again.hold([], 5)
    expect(again.game.all('t_murk')).toHaveLength(2)
  })
})

test('whoever has walked on into the stairs, lets go and turns round, stays', async () => {
  const saved = { v_chapter: 3, v_where: 'cellar', v_arrive: 'stairs' }
  const player = await part.newPlayer(project, { saved, sceneId: 's_cellar' })
  player.hold(['i_up'], 100)
  player.hold([], 30)
  player.hold(['i_down'], 60)
  expect(player.game.scene()).toBe('s_cellar')
})
test('whoever has walked on into the next way lets go, presses again, and is through', async () => {
  const saved = { v_chapter: 5, v_where: 'cellar', v_arrive: 'gate', v_gears: '123' }
  const player = await part.newPlayer(project, { saved, sceneId: 's_cellar' })
  player.hold(['i_up'], 200)
  expect(player.game.scene()).toBe('s_cellar')
  player.hold([], 60)
  expect(player.game.scene()).toBe('s_cellar')
  player.hold(['i_up'], 4)
  player.until('s_room')
})

describe('Orla walks with Juno', () => {
  const saved = { v_chapter: 6, v_where: 'village', v_arrive: 'steps', v_gears: '123', v_told: true }
  /** Free places all over the village, from which the steps can be reached. */
  async function starts(count: number) {
    const player = await part.newPlayer(project, { saved, sceneId: 's_village' })
    player.hold([], 10)
    const { grid, columns, rows } = player.blocked()
    const free = Array.from(grid, (taken, i) => ({
      taken,
      x: (i % columns) * 8 + 4,
      y: Math.floor(i / columns) * 8 + 4,
    })).filter(({ taken, x, y }) => !taken && x > 24 && y > 60 && x < 840 && y < rows * 8 - 24)
    const some = free.filter((_, i) => i % Math.floor(free.length / count) === 0)
    return some.filter((at) => {
      player.game.runtime.placeCopy(player.juno().serial, at)
      return player.wayTo({ x: 704, y: 456 }, 8) !== null
    })
  }
  test('from anywhere in the village, and never far behind', async () => {
    const places = await starts(70)
    expect(places.length).toBeGreaterThan(50)
    for (const at of places) {
      const player = await part.newPlayer(project, { saved, sceneId: 's_village' })
      const { game, hold, walk } = player
      game.runtime.placeCopy(player.juno().serial, at)
      for (let i = 0; i < 12; i++) hold([i % 4 < 2 ? 'i_down' : 'i_up'], 8)
      hold([], 60)
      let far = 0
      const also = () => {
        const [orla, juno] = [game.one('t_orla'), player.juno()]
        far = Math.max(far, Math.hypot(orla.x - juno.x, orla.y - juno.y))
        return []
      }
      walk({ x: 704, y: 456 }, { near: 8, also })
      for (let i = 0; i < 200 && !player.speech(); i++) hold(['i_up'])
      expect(player.value('ending'), `from ${at.x}, ${at.y}`).toBe(2)
      expect(far, `from ${at.x}, ${at.y}`).toBeLessThan(80)
    }
  }, 300_000)
  test('nothing holds somebody who only walks towards the steps and tries another way when stuck', async () => {
    // From further west the river lies between, and one has to look for the way round.
    for (const [i, at] of (await starts(60)).filter(({ x, y }) => x > 420 && y < 520).entries()) {
      const player = await part.newPlayer(project, { saved, sceneId: 's_village' })
      const { game, hold } = player
      game.runtime.placeCopy(player.juno().serial, at)
      let random = i * 7919 + 1
      const next = (below: number) => {
        random = (random * 1103515245 + 12345) % 2147483648
        return Math.floor((random / 2147483648) * below)
      }
      const ARROWS = ['i_left', 'i_right', 'i_up', 'i_down'] as const
      let steps = 0
      while (steps < 60 * 180 && player.value('ending') === 0) {
        const from = player.juno()
        const wish = from.y < 440 && Math.abs(from.x - 704) < 60 ? { x: 660, y: 470 } : { x: 704, y: 440 }
        hold(game.towards(from, wish, ARROWS, 4), 20)
        steps += 20
        const now = player.juno()
        const far = (at: { x: number; y: number }) => Math.hypot(at.x - wish.x, at.y - wish.y)
        if (far(now) > far(from) - 6) {
          const time = 20 + next(160)
          hold([ARROWS[next(4)] as string], time)
          steps += time
        }
      }
      expect(player.value('ending'), `from ${at.x}, ${at.y}`).toBe(2)
    }
  }, 300_000)
})

describe('the Undercroft', () => {
  test('who loses all Hearts is back at the door of the room, with every gear that was found', async () => {
    const saved = { v_chapter: 3, v_where: 'cellar', v_arrive: 'room 2', v_gears: '1' }
    const player = await part.newPlayer(project, { saved, sceneId: 's_cellar' })
    const { game, value, hold } = player
    let least = 3
    for (let i = 0; i < 60 * 40 && !(least === 0 && value('hearts') === 3); i++) {
      hold([])
      const murk = game.all('t_murk')[0]
      if (murk && i % 30 === 0 && value('hearts') !== 0) game.runtime.placeCopy(player.juno().serial, murk)
      least = Math.min(least, Number(value('hearts')))
    }
    expect(least).toBe(0)
    hold([], 30)
    expect([value('hearts'), value('gears')]).toEqual([3, '1'])
    expect(player.juno().x).toBeLessThan(320)
  }, 60_000)
  test('a swing sends a Murk away, and it does no harm for five seconds', async () => {
    const saved = { v_chapter: 3, v_where: 'cellar', v_arrive: 'room 2', v_gears: '1' }
    const player = await part.newPlayer(project, { saved, sceneId: 's_cellar' })
    player.walk({ x: 330, y: 200 }, { also: part.guard(player), seconds: 8 })
    for (let i = 0; i < 300 && !player.game.ran('r_lit'); i++) player.hold(part.guard(player)())
    expect(player.game.ran('r_lit')).toBe(true)
    expect(player.value('hearts')).toBe(3)
  }, 60_000)
  test('a gear goes on its peg from a generous distance, with keys alone too', async () => {
    const saved = { v_chapter: 3, v_gears: '123', v_where: 'board' }
    for (const [dx, dy] of [
      [34, 0],
      [-34, 0],
      [0, 60],
      [0, -56],
      [24, 40],
    ] as const) {
      const player = await part.newPlayer(project, { saved, sceneId: 's_board' })
      player.hold([], 30)
      for (const [i, id] of ['t_gear_small', 't_gear_large', 't_gear_middle'].entries()) {
        const peg = player.game.all('t_peg').find(({ values }) => values.v_peg_place === i + 1)!
        part.drag(player, player.game.one(id), { x: peg.x + dx, y: peg.y + dy })
        expect(player.game.one(id), `${id}, ${dx}, ${dy} beside its peg`).toMatchObject({
          x: peg.x,
          y: peg.y,
        })
      }
      player.until('s_cellar')
    }
    // A press takes it, and a press says where it goes.
    const presser = await part.newPlayer(project, { saved, sceneId: 's_board' })
    presser.hold([], 30)
    for (const [i, id] of ['t_gear_large', 't_gear_small', 't_gear_middle'].entries()) {
      const peg = presser.game.all('t_peg').find(({ values }) => values.v_peg_place === [2, 1, 3][i])!
      const { x, y } = presser.game.one(id)
      presser.game.click({ x: x + 9, y: y - 6 })
      presser.hold([], 20)
      presser.game.click({ x: peg.x - 20, y: peg.y + 30 })
      presser.hold([], 5)
      expect(presser.game.one(id), `${id} by two presses`).toMatchObject({ x: peg.x, y: peg.y })
    }
    presser.until('s_cellar')
    const player = await part.newPlayer(project, { saved, sceneId: 's_board' })
    part.boardByKeys(player)
    expect(player.value('chapter')).toBe(4)
  }, 60_000)
  test('a loose gear is picked up by whoever passes near it', async () => {
    for (const [dx, dy] of [
      [30, 0],
      [-30, 0],
      [0, 30],
      [0, -30],
    ] as const) {
      const saved = { v_chapter: 3, v_where: 'cellar', v_arrive: 'room 3', v_gears: '12' }
      const player = await part.newPlayer(project, { saved, sceneId: 's_cellar' })
      const gear = player.game.all('t_gear_loose').find(({ values }) => values.v_gear === '3')!
      player.game.runtime.placeCopy(player.juno().serial, { x: gear.x + dx, y: gear.y + dy })
      player.hold([], 3)
      expect(player.value('gears')).toBe('123')
    }
  })
  test('a gear on the wrong peg goes back to the tray, and any order works', async () => {
    const saved = { v_chapter: 3, v_gears: '123', v_where: 'board' }
    const player = await part.newPlayer(project, { saved, sceneId: 's_board' })
    const { game, hold } = player
    hold([], 30)
    const [small, large, middle] = ['t_gear_small', 't_gear_large', 't_gear_middle']
    const peg = (place: number) => game.all('t_peg').find(({ values }) => values.v_peg_place === place)!
    const home = game.one(small as string)
    part.drag(player, home, peg(2))
    hold([], 60)
    expect(game.one(small as string)).toMatchObject({ x: home.x, y: home.y })
    part.drag(player, game.one(middle as string), peg(3))
    part.drag(player, game.one(large as string), peg(2))
    part.drag(player, game.one(small as string), peg(1))
    player.until('s_cellar')
    expect(player.value('chapter')).toBe(4)
  }, 60_000)
})
