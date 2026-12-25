import { moment, name, num, ongoing, option, picksNothing, reads, who } from './make.ts'
import type { CatalogueEntry, ParamSpec } from './types.ts'

const control: ParamSpec = { kind: 'control' }
const side: ParamSpec = { kind: 'side', default: 'any' }
const look: ParamSpec = { kind: 'look' }
const pair = { a: who, b: who }

/** Spec 02 section 9, in its order. Trait conditions are in traits.ts. */
export const CONDITIONS: readonly CatalogueEntry[] = [
  // Scene and time
  moment('scene.starts', 'the scene starts', {}, 'begin, first, setup'),
  ongoing('always', 'always', null, {}, 'every step, all the time, forever'),
  moment(
    'time.every',
    'every [seconds] seconds',
    { seconds: { kind: 'number', default: 2, noCopies: true } },
    'repeat, timer, interval, spawn',
  ),
  moment(
    'copy.every',
    "every [seconds] seconds of each [who]'s life",
    { seconds: num(2), who },
    'repeat, interval, age',
  ),
  moment('timer.finishes', 'the timer [name] finishes', { name }, 'countdown, time up, alarm, clock'),
  ongoing(
    'timer.isRunning',
    'the timer [name] is running',
    'the timer [name] is not running',
    { name },
    'countdown, clock',
  ),
  moment('copy.timerFinishes', "[who]'s timer [name] finishes", { who, name }, 'countdown, time up, alarm'),
  ongoing(
    'copy.timerIsRunning',
    "[who]'s timer [name] is running",
    "[who]'s timer [name] is not running",
    { who, name },
    'countdown, clock',
  ),
  // Player
  moment('input.pressed', '[control] is pressed', { control }, 'key, button, tap, gamepad, keyboard'),
  ongoing(
    'input.held',
    '[control] is held',
    '[control] is not held',
    { control },
    'key, button, down, keyboard',
  ),
  moment('input.released', '[control] is let go', { control }, 'key, button, up, release'),
  ongoing(
    'input.device',
    'the player is using [device]',
    'the player is not using [device]',
    { device: option(['keyboard', 'gamepad', 'touch', 'mouse']) },
    'keys, controller, joypad, phone, tablet, finger, hint, help',
  ),
  moment('pointer.pressed', 'the pointer is pressed', {}, 'click, tap, touch, mouse'),
  ongoing(
    'pointer.held',
    'the pointer is held down',
    'the pointer is not held down',
    {},
    'click, touch, mouse',
  ),
  moment('pointer.released', 'the pointer is let go', {}, 'click, touch, mouse, release'),
  moment('pointer.presses', 'the pointer presses [who]', { who }, 'click, tap, touch, mouse'),
  ongoing('pointer.isOver', 'the pointer is over [who]', null, { who }, 'hover, mouse'),
  picksNothing(
    ongoing(
      'pointer.isOverNone',
      'the pointer is not over any [who]',
      null,
      { who },
      'hover, mouse, outside',
    ),
  ),
  moment('button.pressed', 'the button [who] is pressed', { who }, 'click, tap, menu, start'),
  // Speech
  moment(
    'speech.answered',
    'the answer to [name] is [choice]',
    { name, choice: { kind: 'number', default: 1, noCopies: true } },
    'choice, question, reply, talk',
  ),
  moment('speech.finishes', 'the talking finishes', {}, 'speech, dialogue, conversation'),
  ongoing('speech.isOpen', 'someone is talking', 'nobody is talking', {}, 'speech, dialogue, conversation'),
  // Contact and place
  moment('copy.touches', '[a] touches [b]', pair, 'hit, collide, bump, overlap, catch'),
  ongoing(
    'copy.isTouching',
    '[a] is touching [b]',
    '[a] is touching no [b]',
    pair,
    'overlap, collide, on, inside',
  ),
  moment('copy.stopsTouching', '[a] stops touching [b]', pair, 'leave, separate, exit'),
  ongoing(
    'copy.isNear',
    '[a] is within [distance] of [b]',
    '[a] is within [distance] of no [b]',
    { a: who, distance: num(100), b: who },
    'close, distance, range',
  ),
  ongoing(
    'copy.isOutside',
    '[who] is outside the scene [side]',
    '[who] is not outside the scene [side]',
    { who, side },
    'off, gone, left, edge',
  ),
  ongoing(
    'copy.isAtEdge',
    "[who] is at the scene's edge [side]",
    "[who] is not at the scene's edge [side]",
    { who, side },
    'border, wall, boundary',
  ),
  ongoing(
    'copy.isOnScreen',
    '[who] is on screen',
    '[who] is not on screen',
    { who },
    'visible, seen, camera',
  ),
  ongoing(
    'copy.isMoving',
    '[who] is moving',
    '[who] is not moving',
    { who },
    'speed, still, stopped, walking',
  ),
  // Direction and height
  ongoing(
    'copy.isFacing',
    '[who] is facing [direction]',
    '[who] is not facing [direction]',
    { who, direction: { kind: 'direction', default: 270 } },
    'look, turned, direction',
  ),
  ongoing(
    'copy.isFacingCopy',
    '[a] is facing [b], within [degrees] degrees',
    '[a] is facing no [b], within [degrees] degrees',
    { a: who, b: who, degrees: num(45) },
    'sees, look, ahead, in front',
  ),
  ongoing('copy.isOver', '[a] is over [b]', '[a] is over no [b]', pair, 'above, higher, height'),
  ongoing(
    'copy.isBeneath',
    '[a] is beneath [b]',
    '[a] is beneath no [b]',
    pair,
    'under, below, lower, height',
  ),
  ongoing('copy.isInAir', '[who] is in the air', '[who] is not in the air', { who }, 'hop, jump, height'),
  moment('copy.lands', '[who] lands', { who }, 'hop, jump, ground, fall'),
  // Values and numbers
  ongoing(
    'value.compare',
    '[left] [op] [right]',
    null,
    {
      left: { kind: 'any' },
      op: option(['=', '!=', '<', '<=', '>', '>='], '>='),
      right: { kind: 'any' },
    },
    'score, lives, health, equals, more, less, if',
  ),
  reads(
    '[value]',
    ongoing(
      'value.isYes',
      '[value] is yes',
      '[value] is no',
      { value: { kind: 'value' } },
      'true, false, flag, switch',
    ),
  ),
  picksNothing(
    ongoing(
      'copy.noneLeft',
      'there is no [who] left',
      'there is a [who]',
      { who },
      'all gone, count, empty, win',
    ),
  ),
  ongoing(
    'random.chance',
    'with a [percent] % chance',
    null,
    { percent: { kind: 'number', default: 25, noCopies: true } },
    'random, luck, dice, maybe',
  ),
  // Choosing
  ongoing(
    'pick.nearest',
    'choose the [which] [who] to [to]',
    null,
    { which: option(['nearest', 'furthest']), who, to: who },
    'closest, farthest',
  ),
  // Copies and Looks
  moment('copy.appears', '[who] appears', { who }, 'created, new, spawned, born'),
  ongoing(
    'look.is',
    '[who] is showing [look]',
    '[who] is not showing [look]',
    { who, look },
    'animation, picture',
  ),
  moment('look.finishes', '[who] finishes showing [look]', { who, look }, 'animation, end, picture'),
  ongoing(
    'trait.isOn',
    '[trait] is on for [who]',
    '[trait] is off for [who]',
    { trait: { kind: 'trait' }, who },
    'behaviour, active, switch',
  ),
]
