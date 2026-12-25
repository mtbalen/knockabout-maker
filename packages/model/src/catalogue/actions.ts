import { COPY_WRITES } from '../formula/names.ts'
import { action, name, num, option, reads, target, who } from './make.ts'
import type { CatalogueEntry, ParamSpec } from './types.ts'

const text: ParamSpec = { kind: 'text' }
const value: ParamSpec = { kind: 'value' }
const trait: ParamSpec = { kind: 'trait' }
const direction = (degrees: number): ParamSpec => ({ kind: 'direction', default: degrees })
const freeze = option(['sceneWaits', 'sceneCarriesOn'])
const maybe = (spec: ParamSpec): ParamSpec => ({ ...spec, optional: true })
const pointerX = num({ f: '[pointer.x]' })
const pointerY = num({ f: '[pointer.y]' })
const NUMBER_WRITES = COPY_WRITES.filter((property) => property !== 'flipX' && property !== 'flipY')
export const BURSTS = ['puff', 'spark', 'confetti', 'drip', 'dust', 'stars'] as const

/** Where "somewhere" may be. A scene no larger than the view has only the one. */
export const SOMEWHERE = ['theScene', 'theView'] as const

export const ENDINGS = ['won', 'lost', 'neither'] as const
export type Ending = (typeof ENDINGS)[number]
/** What `game.end` says if its words are left out. */
export const ENDING_WORDS: Readonly<Record<Ending, string>> = {
  won: 'You win!',
  lost: 'Game over',
  neither: 'The end',
}

/** Spec 02 section 10, in its order. Trait actions are in traits.ts. */
export const ACTIONS: readonly CatalogueEntry[] = [
  // Create and remove
  {
    ...action(
      'copy.create',
      'create [thing] at [at], moved by [dx], [dy], [ahead] in front',
      { thing: { kind: 'thingType' }, at: who, dx: num(0), dy: num(0), ahead: num(0) },
      'make, spawn, add, shoot, drop',
    ),
    makes: 'thing',
  },
  {
    ...action(
      'copy.createAt',
      'create [thing] at [x], [y] on layer [layer]',
      { thing: { kind: 'thingType' }, x: num(100), y: num(40), layer: maybe({ kind: 'layer' }) },
      'make, spawn, add, place',
    ),
    makes: 'thing',
  },
  {
    ...action(
      'copy.createSomewhere',
      'create [thing] somewhere in [where]',
      { thing: { kind: 'thingType' }, where: option(SOMEWHERE) },
      'make, spawn, add, place, random, anywhere',
    ),
    makes: 'thing',
  },
  action('copy.remove', 'remove [who]', { who }, 'delete, destroy, kill, erase'),
  // Place
  action(
    'copy.moveTo',
    'move [who] to [x], [y]',
    { who, x: num(100), y: num(40) },
    'place, teleport, position',
  ),
  action(
    'copy.moveToCopy',
    'move [who] to [target], [ahead] in front',
    { who, target, ahead: num(0) },
    'follow, attach, carry, dribble',
  ),
  action(
    'copy.moveSomewhere',
    'move [who] somewhere in [where]',
    { who, where: option(SOMEWHERE) },
    'place, teleport, position, random, anywhere',
  ),
  action('copy.moveBy', 'move [who] by [dx], [dy]', { who, dx: num(0), dy: num(-8) }, 'nudge, shift'),
  action('copy.sendHome', 'send [who] back to where it started', { who }, 'reset, return, kick-off'),
  action('copy.keepInside', 'keep [who] inside the scene', { who }, 'edge, border, limit'),
  // Aim and launch
  action('copy.pointAt', 'point [who] at [target]', { who, target }, 'aim, rotate, look'),
  action(
    'copy.pointAtPosition',
    'point [who] at [x], [y]',
    { who, x: pointerX, y: pointerY },
    'aim, rotate, mouse',
  ),
  action(
    'copy.turn',
    'turn [who] to face [direction]',
    { who, direction: direction(270) },
    'rotate, facing, look',
  ),
  action(
    'copy.launch',
    'launch [who] in direction [direction] at speed [speed]',
    { who, direction: direction(90), speed: num(300) },
    'throw, kick, shoot, fire',
  ),
  action(
    'copy.launchTowards',
    'launch [who] [way] [target] at speed [speed]',
    { who, way: option(['towards', 'away']), target, speed: num(300) },
    'throw, kick, shoot, fire, chase',
  ),
  action(
    'copy.launchTo',
    'launch [who] towards [x], [y] at speed [speed]',
    { who, x: pointerX, y: pointerY, speed: num(300) },
    'throw, kick, shoot, fire, mouse',
  ),
  action('copy.stop', 'stop [who]', { who }, 'halt, still'),
  // Height
  action(
    'copy.setHeight',
    "set [who]'s height to [height] over [seconds] seconds",
    { who, height: num(48), seconds: num(0) },
    'raise, lower, lift',
  ),
  action('copy.changeHeight', 'raise [who] by [by]', { who, by: num(8) }, 'lift, lower, height'),
  action('copy.hop', 'make [who] hop [height] high', { who, height: num(24) }, 'jump, height'),
  action('copy.drop', 'drop [who]', { who }, 'fall, height'),
  // Look
  action(
    'look.show',
    'show [look] on [who], [start]',
    { look: { kind: 'look' }, who, start: option(['unlessShown', 'fromTheBeginning']) },
    'animation, picture, change, again, replay',
  ),
  action(
    'look.speed',
    "play [who]'s Look at [speed] % speed",
    { who, speed: num(150) },
    'animation, picture, faster, slower, pause, freeze, run, walk',
  ),
  action(
    'copy.setProperty',
    "set [who]'s [property] to [to]",
    { who, property: option(COPY_WRITES, 'size'), to: { kind: 'any' } },
    'size, opacity, angle, speed, flip, grow',
  ),
  action(
    'copy.changeProperty',
    "change [who]'s [property] by [by]",
    { who, property: option(NUMBER_WRITES, 'size'), by: num(10) },
    'size, opacity, angle, speed, grow, shrink',
  ),
  action('copy.show', 'show [who]', { who }, 'visible, appear'),
  action('copy.hide', 'hide [who]', { who }, 'invisible, vanish'),
  action('copy.toFront', 'bring [who] to the front', { who }, 'order, above, top'),
  action('copy.toBack', 'send [who] to the back', { who }, 'order, behind, bottom'),
  action('text.set', 'make [who] read [text]', { who, text }, 'message, label, write, say'),
  // Speech
  action(
    'speech.say',
    '[who] says [text], [freeze]',
    { who, text, freeze },
    'talk, dialogue, message, speak',
  ),
  action(
    'speech.ask',
    '[who] asks [text] with choices [choice1], [choice2], [choice3], [choice4], called [name], [freeze]',
    {
      who,
      text,
      choice1: maybe(text),
      choice2: maybe(text),
      choice3: maybe(text),
      choice4: maybe(text),
      name,
      freeze,
    },
    'question, talk, dialogue, choice',
  ),
  action('speech.close', 'stop the talking', {}, 'dialogue, end'),
  // Values and timers
  reads(
    'mark that [value]',
    action(
      'value.set',
      'set [value] to [to]',
      { value, to: { kind: 'any' } },
      'score, lives, change, variable',
    ),
  ),
  action('value.add', 'add [amount] to [value]', { amount: num(10), value }, 'score, plus, increase, points'),
  action(
    'value.take',
    'take [amount] from [value]',
    { amount: num(1), value },
    'lives, minus, subtract, damage',
  ),
  action('value.flip', 'switch [value] between yes and no', { value }, 'toggle, flag'),
  action(
    'timer.start',
    'start the timer [name] for [seconds] seconds',
    { name, seconds: num(60) },
    'countdown, clock, wait',
  ),
  action('timer.stop', 'stop the timer [name]', { name }, 'countdown, cancel'),
  action(
    'copy.startTimer',
    "start [who]'s timer [name] for [seconds] seconds",
    { who, name, seconds: num(3) },
    'countdown, wait, delay',
  ),
  action('copy.stopTimer', "stop [who]'s timer [name]", { who, name }, 'countdown, cancel'),
  // Traits
  {
    ...action('trait.on', 'turn on [trait] for [who]', { trait, who }, 'behaviour, enable, switch'),
    sentenceMover: 'switch [who] to [trait]',
  },
  action('trait.off', 'turn off [trait] for [who]', { trait, who }, 'behaviour, disable'),
  action(
    'trait.set',
    "set [who]'s [trait] [setting] to [to]",
    { who, trait, setting: { kind: 'setting' }, to: { kind: 'any' } },
    'behaviour, speed, jump, gravity',
  ),
  // Sound
  action(
    'sound.play',
    'play sound [sound] at volume [volume]',
    { sound: { kind: 'sound' }, volume: num(100) },
    'noise, effect',
  ),
  action('sound.stopAll', 'stop all sounds', {}, 'quiet, silence'),
  action('music.play', 'play music [music]', { music: { kind: 'music' } }, 'song, tune'),
  action('music.stop', 'stop the music', {}, 'quiet, silence'),
  action('music.setVolume', 'set the music volume to [volume]', { volume: num(50) }, 'quieter, louder'),
  // Scene and game
  action('scene.go', 'go to scene [scene]', { scene: { kind: 'scene' } }, 'level, change, screen'),
  action('scene.next', 'go to the next scene', {}, 'level, forward'),
  action('scene.restart', 'restart this scene', {}, 'again, retry, level'),
  action('game.restart', 'restart the game', {}, 'again, new game, reset'),
  action(
    'game.end',
    'end the game: [result], saying [words]',
    { result: option(ENDINGS), words: maybe(text) },
    'win, won, lose, lost, game over, victory, finish, stop',
  ),
  action('saved.forget', 'forget all saved values', {}, 'erase, reset, high score'),
  action(
    'camera.shake',
    'shake the screen with strength [strength] for [seconds] seconds',
    { strength: num(6), seconds: num(0.3) },
    'rumble, explosion',
  ),
  action(
    'camera.zoom',
    'zoom the camera to [zoom] % over [seconds] seconds',
    { zoom: num(150), seconds: num(0.4) },
    'close up, closer, magnify, bigger, view, wide',
  ),
  action(
    'effect.burst',
    'burst [preset] at [at]',
    { preset: option(BURSTS, 'confetti'), at: who },
    'particles, explosion',
  ),
  // Its whole effect is the juice it carries (spec 07).
  action('juice.play', 'show an effect on [who]', { who }, 'juice, shake, squash, flash, feel, impact'),
]
