import { describe, expect, it } from 'vitest'
import { askTrait, hop, setHeight, setTrait } from '../core/index.ts'
import { Play, type RoomPlan, room, type ThingPlan } from './testing.ts'

type Settings = NonNullable<NonNullable<ThingPlan['traits']>['draggable']>
/** The view shows 640 by 360 from the scene's corner, so in a flat scene the pointer is where it seems. */
const table = (settings: Settings = {}, more: Partial<RoomPlan> = {}) =>
  new Play(
    room({
      groups: { taken: ['Tray', 'Card'] },
      things: {
        Card: { traits: { draggable: settings } },
        Tray: { box: [-32, -32, 64, 64] },
        Wall: { traits: { solid: {} }, box: [-10, -60, 20, 120] },
        Start: { kind: 'button', box: [-30, -10, 60, 20] },
        Sign: {},
        ...more.things,
      },
      copies: more.copies ?? [['Card', 100, 100]],
      view: more.view ?? 'flat',
      ...(more.camera ? { camera: more.camera } : {}),
    }),
  )
const at = (play: Play, i = 0) => [play.one('Card', i).x, play.one('Card', i).y]
const says = (play: Play, i = 0) => play.trait('Card', 'draggable', i).readings
const count = (play: Play, id: string) => play.steps(`draggable.${id}`).length

describe('by pointer', () => {
  it('is picked up where it is pressed, keeps that place under the pointer, and is dropped', () => {
    const play = table().point({ x: 103, y: 98 })
    expect([at(play), says(play).isHeld, count(play, 'isPickedUp')]).toEqual([[100, 100], true, 1])
    play.point({ x: 200, y: 150 })
    expect(at(play)).toEqual([197, 152])
    play.point({ x: 210, y: 150, state: 'up' })
    expect([at(play), says(play).isHeld, count(play, 'isDropped')]).toEqual([[207, 152], false, 1])
    play.point({ x: 300, y: 300, state: 'hover' })
    expect(at(play)).toEqual([207, 152])
    expect([count(play, 'isPickedUp'), count(play, 'goesBack')]).toEqual([1, 0])
  })
  it('a press beside it, or a pointer already down that slides over it, does nothing', () => {
    const play = table().point({ x: 120, y: 100 }).point({ x: 100, y: 100 }).point({ x: 150, y: 100 })
    expect([at(play), count(play, 'isPickedUp')]).toEqual([[100, 100], 0])
  })
  it('a lost pointer lets go of it where it is', () => {
    const play = table().point({ x: 100, y: 100 }).point({ x: 160, y: 100 }).step()
    expect([at(play), count(play, 'isDropped')]).toEqual([[160, 100], 1])
  })
  it('the front one is taken, and brought to the front unless that is off', () => {
    const copies: RoomPlan['copies'] = [
      ['Card', 100, 100],
      ['Card', 104, 100],
    ]
    const play = table({}, { copies }).point({ x: 102, y: 100 })
    expect([says(play, 0).isHeld, says(play, 1).isHeld]).toEqual([undefined, true])
    const z = (settings: Settings) => table(settings, { copies }).point({ x: 93, y: 100 }).one('Card').z
    expect([z({}), z({ bringToFront: false })]).toEqual([1, 0])
  })
  it('a picture lying on top does not get in the way, a button does', () => {
    const on = (name: string) =>
      table(
        {},
        {
          copies: [
            ['Card', 100, 100],
            [name, 100, 100],
          ],
        },
      ).point({ x: 100, y: 100 })
    expect([count(on('Sign'), 'isPickedUp'), count(on('Start'), 'isPickedUp')]).toEqual([1, 0])
  })
  it('two fingers hold two', () => {
    const play = table(
      {},
      {
        copies: [
          ['Card', 100, 100],
          ['Card', 200, 100],
        ],
      },
    )
    play.point({ x: 100, y: 100, id: 1 }, { x: 200, y: 100, id: 2 })
    play.point({ x: 110, y: 100, id: 1 }, { x: 200, y: 150, id: 2 })
    expect([at(play, 0), at(play, 1)]).toEqual([
      [110, 100],
      [200, 150],
    ])
    play.point({ x: 120, y: 100, id: 1 })
    expect([says(play, 0).isHeld, says(play, 1).isHeld]).toEqual([true, false])
  })
  it('one that is hidden, or whose trait is off, stays', () => {
    const hidden = table({}, { copies: [['Card', 100, 100, { visible: false }]] }).point({ x: 100, y: 100 })
    expect(count(hidden, 'isPickedUp')).toBe(0)
    const off = table().rule((world, p) => setTrait(world, p.one('Card'), 'draggable', false))
    expect(count(off.point({ x: 100, y: 100 }), 'isPickedUp')).toBe(0)
  })
  it('switched off while held, it stays where it is and says nothing', () => {
    const play = table().point({ x: 100, y: 100 }).point({ x: 150, y: 100 })
    play.rules = (world, p) => setTrait(world, p.one('Card'), 'draggable', false)
    play.point({ x: 150, y: 100 }).point({ x: 200, y: 100 })
    expect([at(play), count(play, 'isDropped'), says(play)]).toEqual([[150, 100], 0, {}])
  })
  it('a rule can make the player let go; it is not picked up again until the next press', () => {
    const play = table().point({ x: 100, y: 100 }).point({ x: 150, y: 100 })
    play.rules = (world, p) => askTrait(world, p.one('Card'), 'draggable', 'letGo')
    play.point({ x: 160, y: 100 })
    play.rules = null
    play.point({ x: 200, y: 100 }).point({ x: 250, y: 100 })
    expect([at(play), count(play, 'isDropped')]).toEqual([[160, 100], 1])
  })
  it('the speech box takes the press first', () => {
    const play = table().ask()
    expect(count(play.point({ x: 100, y: 100 }), 'isPickedUp')).toBe(0)
  })
})

describe('settings', () => {
  const pull = (settings: Settings, more: Partial<RoomPlan> = {}) =>
    at(table(settings, more).point({ x: 100, y: 100 }).point({ x: 213, y: 171 }))
  it('one direction only', () => {
    expect([pull({}), pull({ direction: 'leftRight' }), pull({ direction: 'upDown' })]).toEqual([
      [213, 171],
      [213, 100],
      [100, 171],
    ])
  })
  it('snaps to a grid, along the directions it moves in', () => {
    expect(pull({ grid: 32 })).toEqual([224, 160])
    expect(pull({ grid: 32, direction: 'leftRight' })).toEqual([224, 100])
  })
  it('is blocked by Solids, unless that is off', () => {
    const copies: RoomPlan['copies'] = [
      ['Card', 100, 100],
      ['Wall', 160, 100],
    ]
    expect(pull({}, { copies })).toEqual([142, 171])
    expect(pull({ blockedBySolids: false }, { copies })).toEqual([213, 171])
  })
  const board: RoomPlan['copies'] = [
    ['Card', 100, 100],
    ['Tray', 200, 100],
    ['Card', 300, 100],
  ]
  const drop = (settings: Settings, x: number) => {
    const play = table(settings, { copies: board }).point({ x: 100, y: 100 }).point({ x, y: 100 })
    const may = says(play).canDrop
    play.point({ x, y: 100, state: 'up' })
    return [may, says(play).canDrop, at(play)[0], count(play, 'isDropped'), count(play, 'goesBack')]
  }
  it('not on a Thing or Group: it goes back there, and that is not a drop', () => {
    expect(drop({ notOn: 't_tray' }, 200)).toEqual([false, false, 100, 0, 1])
    expect(drop({ notOn: 't_tray' }, 300)).toEqual([true, false, 300, 1, 0])
    expect(drop({ notOn: 'g_taken' }, 300)).toEqual([false, false, 100, 0, 1])
    expect(drop({ notOn: 't_card' }, 200)).toEqual([true, false, 200, 1, 0])
  })
  it('edges that only meet fit side by side, and it never counts itself', () => {
    expect(drop({ notOn: 't_tray' }, 160)).toEqual([true, false, 160, 1, 0])
    expect(drop({ notOn: 't_tray' }, 161)).toEqual([false, false, 100, 0, 1])
  })
  it('returns if it is dropped outside a Thing', () => {
    expect(drop({ returnUnlessOn: 't_tray' }, 210)).toEqual([true, false, 210, 1, 0])
    expect(drop({ returnUnlessOn: 't_tray' }, 280)).toEqual([false, false, 100, 0, 1])
  })
  it('the return is a jump, seen by the rules of the same step', () => {
    const play = table({ returnUnlessOn: 't_tray' }, { copies: board })
      .point({ x: 100, y: 100 })
      .point({ x: 400, y: 100 })
    let seen = 0
    play.rules = (_world, p) => {
      seen = p.one('Card').x
    }
    play.point({ x: 400, y: 100, state: 'up' })
    expect([seen, play.one('Card').snap]).toEqual([100, true])
  })
})

describe('with movers', () => {
  const things = { Card: { traits: { draggable: {}, topDownMover: { controlledBy: 'rules' } } } as ThingPlan }
  it('holding suspends the mover, and it starts from rest', () => {
    const walker = {
      Card: { traits: { draggable: {}, chaser: { target: 't_tray', range: 0 } } } as ThingPlan,
    }
    const play = table(
      {},
      {
        things: walker,
        copies: [
          ['Card', 100, 100],
          ['Tray', 500, 100],
        ],
      },
    ).step(10)
    expect(at(play)).toEqual([115, 100])
    play.point({ x: 115, y: 100 })
    for (let i = 0; i < 10; i++) play.point({ x: 115, y: 200 })
    expect(at(play)).toEqual([115, 200])
    play.step(1)
    expect([at(play), play.one('Card').vx, play.one('Card').vy]).toEqual([[115, 200], 0, 0])
    expect(at(play.step(10))[0]).toBeGreaterThan(125)
  })
  it('it faces the way it did', () => {
    const play = table({}, { things }).point({ x: 100, y: 100 }).point({ x: 100, y: 300 })
    expect(play.one('Card').facing).toBe(0)
  })
  it('nothing pushes what a player holds', () => {
    const both = {
      Card: { traits: { draggable: {}, topDownMover: { controlledBy: 'rules' } } } as ThingPlan,
      Ram: {
        traits: { solid: {}, topDownMover: { controlledBy: 'player2' } },
        box: [-10, -30, 20, 60],
      } as ThingPlan,
    }
    const play = table(
      {},
      {
        things: both,
        copies: [
          ['Card', 100, 100],
          ['Ram', 70, 100],
        ],
      },
    )
    play.point({ x: 100, y: 100 })
    for (let i = 0; i < 20; i++)
      play.step(1, ['right2'], { pointers: [{ id: 1, state: 'down', x: 1600, y: 1600 }] })
    expect(play.one('Ram').x).toBeGreaterThan(90)
    expect([at(play), play.one('Card').squashed]).toEqual([[100, 100], false])
  })
  it('a Solid one pushes', () => {
    const crate = {
      Card: { traits: { solid: {}, draggable: {} } } as ThingPlan,
      Tansy: { traits: { topDownMover: { controlledBy: 'rules' } } } as ThingPlan,
    }
    const play = table(
      {},
      {
        things: crate,
        copies: [
          ['Card', 100, 100],
          ['Tansy', 130, 100],
        ],
      },
    )
    play.point({ x: 100, y: 100 }).point({ x: 120, y: 100 })
    expect(play.one('Tansy').x).toBe(136)
  })
})

describe('in an isometric scene', () => {
  it('slides along the ground at its own height', () => {
    // Ground (100, 100) at height 20 is seen at (0, 80), and the camera centre at (0, 100).
    const play = table(
      {},
      { view: 'isometric', camera: { x: 100, y: 100 }, copies: [['Card', 100, 100, { height: 20 }]] },
    )
    const [x, y] = [320, 180 - 20]
    play.point({ x, y }).point({ x: x + 40, y: y + 10 })
    // 40 right and 10 down on the screen: 10 + 20 east, 10 - 20 south.
    expect([at(play), play.one('Card').height]).toEqual([[130, 90], 20])
  })
  it('goes back to the height it had, too', () => {
    const copies: RoomPlan['copies'] = [['Card', 100, 100, { height: 30 }]]
    const play = table(
      { returnUnlessOn: 't_tray' },
      { view: 'isometric', camera: { x: 100, y: 100 }, copies },
    )
    play.point({ x: 320, y: 145 })
    play.rules = (world, p) => setHeight(world, p.one('Card'), 5)
    play.point({ x: 330, y: 150 })
    play.rules = null
    expect(play.one('Card').height).toBe(5)
    play.step()
    expect([at(play), play.one('Card').height, count(play, 'goesBack')]).toEqual([[100, 100], 30, 1])
  })
  it('finishes a hop while it is held', () => {
    const play = table({}, { view: 'isometric', camera: { x: 100, y: 100 } })
    play.rule((world, p) => hop(world, p.one('Card'), 24))
    play.point({ x: 320, y: 175 })
    for (let i = 0; i < 30; i++) play.point({ x: 320, y: 175 })
    expect([says(play).isHeld, play.one('Card').height, count(play, 'isPickedUp')]).toEqual([true, 0, 1])
  })
})

describe('by keyboard or gamepad', () => {
  it('Action 1 picks up and drops, directions move by 8 px', () => {
    const play = table().step(1)
    expect(play.world.highlight).toBe(1)
    play.step(1, ['action1'])
    expect(says(play).isHeld).toBe(true)
    play.step(1).step(1, ['right']).step(1).step(1, ['right', 'down']).step(1)
    expect(at(play)).toEqual([116, 108])
    play.step(1, ['action1', 'left'])
    expect([says(play).isHeld, count(play, 'isDropped')]).toEqual([false, 1])
    expect(at(play)).toEqual([116, 108])
    play.step(1).step(1, ['right'])
    expect(at(play)).toEqual([116, 108])
  })
  it('or by its grid, and holding a direction repeats it', () => {
    const play = table({ grid: 32 }).step(1, ['action1']).step(1).step(1, ['right'])
    expect(at(play)).toEqual([128, 100])
    expect(at(play.step(17, ['right']))[0]).toBe(128)
    expect(at(play.step(1, ['right']))[0]).toBe(160)
    expect(at(play.step(4, ['right']))[0]).toBe(192)
  })
  it('the second player can move it too, and hold a direction', () => {
    const play = table().step(1, ['action12']).step(1).step(1, ['down2'])
    expect(at(play)).toEqual([100, 108])
    expect(at(play.step(18, ['down2']))).toEqual([100, 116])
  })
  it('goes back if it may not lie there', () => {
    const copies: RoomPlan['copies'] = [
      ['Card', 100, 100],
      ['Tray', 140, 100],
    ]
    const play = table({ notOn: 't_tray' }, { copies }).step(1, ['action1']).step(1).step(1, ['right'])
    expect(says(play).canDrop).toBe(false)
    play.step(1, ['action1'])
    expect([at(play), count(play, 'goesBack')]).toEqual([[100, 100], 1])
  })
  it('moves along the tiles in an isometric scene, Up being north', () => {
    const play = table({}, { view: 'isometric', camera: { x: 100, y: 100 } })
      .step(1, ['action1'])
      .step(1)
    expect(at(play.step(1, ['up']))).toEqual([100, 92])
  })
})
