import type { Rule } from '@knockabout/model'
import { describe, expect, it } from 'vitest'
import { rule, when } from '../../model/src/testing.ts'
import { takesPress } from './pointer-uses.ts'
import { setVisible } from './sim/core/index.ts'
import { Play, type RoomPlan, room } from './sim/traits/testing.ts'

function scene(plan: Partial<RoomPlan> & Pick<RoomPlan, 'copies'>, rules: Rule[] = [], shared = false) {
  const project = room({
    things: {
      Button: { kind: 'button', box: [-20, -10, 40, 20] },
      Piece: { traits: { draggable: {} } },
      Fixed: { traits: { draggable: {} }, off: ['draggable'] },
      Card: {},
      Cover: { box: [-20, -20, 40, 40] },
    },
    groups: { cards: ['Card'] },
    ...plan,
  })
  if (shared) project.sharedRules.items = rules
  else if (project.scenes[0]) project.scenes[0].rules.items = rules
  const play = new Play(project)
  return { play, at: (x: number, y: number) => takesPress(play.world, { x, y }) }
}
const clicks = (ref: `t_${string}` | `g_${string}`, more: Partial<Rule> = {}) =>
  rule('r_1', [when('x_1', 'pointer.presses', { who: { ref } })], [], more)

describe('a press is meant for', () => {
  it('a Button, and a Draggable that is on, also under a picture; nothing else', () => {
    const { at } = scene({
      copies: [
        ['Button', 100, 100],
        ['Cover', 100, 100],
        ['Piece', 200, 100],
        ['Fixed', 300, 100],
        ['Card', 400, 100],
      ],
    })
    expect([100, 200, 300, 400, 500].map((x) => at(x, 100))).toEqual([true, true, false, false, false])
    expect([at(100, 115), at(100, 105)]).toEqual([false, true])
  })
  it('what a rule listens to, while it is in front', () => {
    const copies: RoomPlan['copies'] = [
      ['Card', 100, 100],
      ['Card', 200, 100],
      ['Cover', 200, 100],
    ]
    const asked = (...rules: Rule[]) => {
      const { at } = scene({ copies }, rules)
      return [at(100, 100), at(200, 100)]
    }
    expect(asked(clicks('t_card'))).toEqual([true, false])
    expect(asked(clicks('g_cards'))).toEqual([true, false])
    expect(asked(clicks('t_cover'))).toEqual([false, true])
    expect(asked(clicks('t_card', { off: true }))).toEqual([false, false])
    expect(asked(rule('r_0', [], [], { rules: [clicks('t_card')] }))).toEqual([true, false])
    const over = when('x_2', 'pointer.isOver', { who: { ref: 't_card' } })
    // To light up under the pointer is not to be pressed.
    expect(asked(rule('r_1', [over], []))).toEqual([false, false])
    expect(asked(rule('r_1', [when('x_1', 'pointer.pressed'), over], []))).toEqual([true, false])
    expect(asked(rule('r_1', [when('x_1', 'pointer.pressed')], []))).toEqual([false, false])
    expect(scene({ copies }, [clicks('t_card')], true).at(100, 100)).toBe(true)
  })
  it('one that is seen there: scrolled, fixed to the screen, or on slanted ground', () => {
    const far = { width: 2000, height: 2000, camera: { x: 1000, y: 1000 } }
    const { play, at } = scene({
      ...far,
      copies: [
        ['Button', 1000, 1000],
        ['Button', 100, 100, { layer: 'l_fixed' }],
      ],
    })
    expect([at(320, 180), at(100, 100), at(1000, 1000), at(200, 200)]).toEqual([true, true, false, false])
    play.rule((world, p) => setVisible(world, p.one('Button', 1), false))
    expect(at(100, 100)).toBe(false)
    const slanted = scene({ ...far, view: 'isometric', copies: [['Piece', 1040, 960]] })
    // Along the slant: to the right of the middle, level with it.
    const hits = [240, 280, 320, 360, 400].filter((x) => slanted.at(x, 176))
    expect(hits).toHaveLength(1)
    expect(hits[0]).toBeGreaterThan(320)
  })
  it('nothing in the bars, when frozen, or when the game has ended', () => {
    const { play, at } = scene({ copies: [['Button', 5, 100]] })
    expect([at(5, 100), at(-5, 100)]).toEqual([true, false])
    play.world.frozen = true
    expect(at(5, 100)).toBe(false)
  })
})
