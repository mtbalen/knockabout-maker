// What traits and their settings are called: spec 03 section 6. The first settings of each are the main ones.
import {
  type ProjectDoc,
  type SettingData,
  TRAITS,
  type TraitAttachment,
  type TraitType,
} from '@knockabout/model'

export interface SettingWords {
  words: string
  unit?: string
  options?: Record<string, string>
}
export interface TraitWords {
  /** For the list of traits to add. */
  about: string
  /** How many of its settings are shown before "More". */
  main: number
  settings: Record<string, SettingWords>
}
const SPEED = 'px/s'
const CHANGE = 'px/s each second'
const SECONDS = 'seconds'
const BY: SettingWords = {
  words: 'Controlled by',
  options: {
    ...{ player1: 'Player 1', player2: 'Player 2', patrol: 'Itself, to and fro', rules: 'Rules only' },
  },
}
const THING = { everything: 'Everything', off: 'Anywhere' }

export const TRAIT_WORDS: Record<TraitType, TraitWords> = {
  platformWalker: {
    about: 'Runs, jumps and falls. For side-on scenes.',
    main: 4,
    settings: {
      controlledBy: BY,
      topSpeed: { words: 'Top speed', unit: SPEED },
      jumpHeight: { words: 'Jump height', unit: 'px' },
      extraJumps: { words: 'Extra jumps in the air' },
      speedUp: { words: 'Speeds up', unit: CHANGE },
      slowDown: { words: 'Slows down', unit: CHANGE },
      airControl: { words: 'Control in the air, 1 is full' },
      gravity: { words: 'Gravity', unit: CHANGE },
      fallSpeed: { words: 'Fastest fall', unit: SPEED },
      shortHop: { words: 'A quick press jumps lower' },
      coyoteTime: { words: 'Can still jump after a ledge for', unit: SECONDS },
      jumpBuffer: { words: 'Remembers an early jump for', unit: SECONDS },
      turnAtEdges: { words: 'Turns back at edges, when it walks by itself' },
    },
  },
  topDownMover: {
    about: 'Walks any way. For scenes from above, and isometric ones.',
    main: 3,
    settings: {
      controlledBy: BY,
      topSpeed: { words: 'Top speed', unit: SPEED },
      directions: {
        words: 'Directions',
        options: {
          ...{
            eight: 'Eight',
            four: 'Four',
            leftRight: 'Left and right',
            upDown: 'Up and down',
            any: 'Any angle',
          },
        },
      },
      speedUp: { words: 'Speeds up', unit: CHANGE },
      slowDown: { words: 'Slows down', unit: CHANGE },
      turnToFace: { words: 'Turns its picture the way it goes' },
      keepInside: { words: 'Stays inside the scene' },
      arrowsFollow: { words: 'Arrows follow', options: { screen: 'the screen', tiles: 'the tiles' } },
      hopControl: { words: 'Hops with', options: { off: 'Nothing: it never hops' } },
      hopHeight: { words: 'Hop height', unit: 'px' },
    },
  },
  projectile: {
    about: 'Flies straight until it hits something. For shots and rain.',
    main: 4,
    settings: {
      speed: { words: 'Speed', unit: SPEED },
      direction: { words: 'Direction', unit: 'degrees', options: { angle: 'The way it is turned' } },
      onSolid: {
        words: 'At something Solid',
        options: { remove: 'it is removed', stop: 'it stops', passThrough: 'it goes through' },
      },
      lifetime: { words: 'Lasts', unit: `${SECONDS}, 0 is for ever` },
      gravity: { words: 'Gravity', unit: CHANGE },
      removeOutside: { words: 'Removed outside the scene' },
      turnToFace: { words: 'Turns its picture the way it goes' },
    },
  },
  bouncer: {
    about: 'Bounces off edges and Solid things. For balls.',
    main: 3,
    settings: {
      speed: { words: 'Speed', unit: SPEED },
      startAngle: { words: 'Starts towards', unit: 'degrees', options: { random: 'Any way, by chance' } },
      gravity: { words: 'Gravity', unit: CHANGE },
      energyKept: { words: 'Speed kept at a bounce', unit: '%' },
      slowDown: { words: 'Slows down', unit: CHANGE },
      avoidFlatAngles: { words: 'Never gets stuck going straight across' },
      edgeEast: { words: 'Bounces at the right edge (east)' },
      edgeSouth: { words: 'Bounces at the bottom edge (south)' },
      edgeWest: { words: 'Bounces at the left edge (west)' },
      edgeNorth: { words: 'Bounces at the top edge (north)' },
    },
  },
  pathFollower: {
    about: 'Goes along a path you draw. For lifts and guards.',
    main: 4,
    settings: {
      path: { words: 'Path' },
      speed: { words: 'Speed', unit: SPEED },
      atEnd: {
        words: 'At the end',
        options: { backAndForth: 'back and forth', loop: 'round again', stop: 'stop' },
      },
      wait: { words: 'Waits at each point', unit: SECONDS },
      startPosition: { words: 'Starts part-way', unit: '%' },
      ease: { words: 'Starts and stops gently' },
      turnToFace: { words: 'Turns its picture the way it goes' },
    },
  },
  chaser: {
    about: 'Follows a Thing, or runs from it. For enemies and pets.',
    main: 4,
    settings: {
      target: { words: 'Follows' },
      speed: { words: 'Speed', unit: SPEED },
      range: { words: 'Notices within, 0 is any distance', unit: 'px' },
      mode: { words: 'Goes', options: { towards: 'towards it', away: 'away from it' } },
      stopWithin: { words: 'Stops this near', unit: 'px' },
      turningLimit: { words: 'Turns at most, 0 is any', unit: 'degrees/s' },
    },
  },
  car: {
    about: 'Steers, grips and slides. For racing.',
    main: 10,
    settings: {
      controlledBy: BY,
      steering: {
        words: 'Steering',
        options: { automatic: 'Automatic', wheel: 'Like a wheel', point: 'Points where you press' },
      },
      goesByItself: { words: 'Goes by itself' },
      topSpeed: { words: 'Top speed', unit: SPEED },
      speedUp: { words: 'Speeds up', unit: CHANGE },
      brake: { words: 'Brakes', unit: CHANGE },
      turnRate: { words: 'Turns', unit: 'degrees/s' },
      grip: { words: 'Grip', unit: CHANGE },
      slideControl: { words: 'Slides with', options: { off: 'Nothing: it never slides' } },
      bounce: { words: 'Bounce', unit: '%' },
      slowDown: { words: 'Slows down', unit: CHANGE },
      reverseSpeed: { words: 'Reverse speed', unit: SPEED },
      slideGrip: { words: 'Grip in a slide', unit: '%' },
      weight: { words: 'Weight' },
      bumpsCars: { words: 'Bumps into other cars' },
      speedHere: { words: 'Speed at the start', unit: '%' },
      gripHere: { words: 'Grip at the start', unit: '%' },
    },
  },
  solid: {
    about: 'Stops what moves into it. For walls and floors.',
    main: 1,
    settings: { affects: { words: 'Stops', options: THING } },
  },
  oneWayLedge: {
    about: 'Stood on from above, passed from below. For side-on scenes.',
    main: 1,
    settings: { dropThrough: { words: 'Down drops through it' } },
  },
  draggable: {
    about: 'The player moves it with the pointer. For puzzles and cards.',
    main: 4,
    settings: {
      direction: {
        words: 'Moves',
        options: { any: 'any way', leftRight: 'left and right', upDown: 'up and down' },
      },
      returnUnlessOn: { words: 'Only on', options: { off: 'Anything' } },
      notOn: { words: 'Not on', options: { off: 'Nothing' } },
      grid: { words: 'Snaps to a grid of, 0 is none', unit: 'px' },
      blockedBySolids: { words: 'Solid things block it' },
      bringToFront: { words: 'Comes to the front when held' },
    },
  },
  cameraTarget: {
    about: 'The view follows it.',
    main: 2,
    settings: {
      smoothing: { words: 'Lags behind by, 0 to 1' },
      lookAhead: { words: 'Looks ahead', unit: 'px' },
      deadZoneWidth: { words: 'Moves freely across', unit: 'px' },
      deadZoneHeight: { words: 'Moves freely down', unit: 'px' },
      keepInside: { words: 'The view stays inside the scene' },
    },
  },
  screenWrap: {
    about: 'Leaves on one side and comes back on the other.',
    main: 2,
    settings: {
      direction: {
        words: 'Goes round',
        options: { both: 'every side', leftRight: 'left and right', upDown: 'top and bottom' },
      },
      edge: { words: 'At the edge of', options: { scene: 'the scene', view: 'the view' } },
    },
  },
  fades: {
    about: 'Fades in and out. For smoke, ghosts and messages.',
    main: 3,
    settings: {
      start: {
        words: 'Fades out',
        options: { whenRemoved: 'when it is removed', afterTime: 'after a time' },
      },
      fadeOut: { words: 'Fading out takes', unit: SECONDS },
      fadeIn: { words: 'Fading in takes', unit: SECONDS },
      after: { words: 'Begins after', unit: SECONDS },
    },
  },
}

/** "Player 1, 160 px/s". Things, controls and paths by their names. */
export function settingText(project: ProjectDoc, type: TraitType, key: string, value: SettingData): string {
  const { options, unit } = TRAIT_WORDS[type].settings[key] ?? {}
  if (typeof value === 'string' && options?.[value]) return options[value]
  if (typeof value === 'boolean') return value ? 'yes' : 'no'
  if (typeof value === 'number') return unit ? `${value} ${unit}` : String(value)
  return nameOf(project, value) ?? 'not chosen yet'
}
const nameOf = (project: ProjectDoc, id: string) =>
  [...project.things, ...project.groups, ...project.controls, ...project.paths].find((each) => each.id === id)
    ?.name ?? project.controls.find(({ role }) => role === id)?.name

export const settingOf = (
  { type, settings }: Pick<TraitAttachment, 'type' | 'settings'>,
  key: string,
): SettingData => settings[key] ?? (TRAITS[type].settings[key]?.default as SettingData)

/** The one plain line under a trait's name. */
export function traitLine(project: ProjectDoc, trait: Pick<TraitAttachment, 'type' | 'settings'>): string {
  const say = (key: string) => settingText(project, trait.type, key, settingOf(trait, key))
  switch (trait.type) {
    case 'platformWalker':
    case 'topDownMover':
    case 'car':
      return `${say('controlledBy')}, ${say('topSpeed')}`
    case 'projectile': {
      // An end that nobody remembers looks like a fault.
      const lasts = settingOf(trait, 'lifetime')
      return typeof lasts === 'number' && lasts > 0
        ? `${say('speed')}, gone after ${lasts} ${lasts === 1 ? 'second' : 'seconds'}`
        : settingOf(trait, 'removeOutside') && settingOf(trait, 'onSolid') === 'remove'
          ? `${say('speed')}, until it hits something solid or is outside`
          : `${say('speed')}`
    }
    case 'bouncer':
      return `${say('speed')}`
    case 'pathFollower':
      return settingOf(trait, 'path') === ''
        ? 'It has no path yet'
        : `${say('path')}, ${say('speed')}, ${say('atEnd')}`
    case 'chaser': {
      if (settingOf(trait, 'target') === '') return 'It has nothing to follow yet'
      const way = say('mode') === 'towards it' ? 'Towards' : 'Away from'
      // One that is too far away stands still, which looks like a fault.
      const near = settingOf(trait, 'range') === 0 ? '' : `, once within ${say('range')}`
      return `${way} ${say('target')}, ${say('speed')}${near}`
    }
    case 'solid':
      return `Stops ${lower(say('affects'))}`
    case 'oneWayLedge':
      return settingOf(trait, 'dropThrough') ? 'Down drops through it' : 'Nothing drops through it'
    case 'draggable':
      return `Moves ${say('direction')}`
    case 'cameraTarget':
      return 'The view follows it'
    case 'screenWrap':
      return `Goes round ${say('direction')}`
    case 'fades':
      return `Fades out ${say('start')}, in ${say('fadeOut')}`
  }
}
const lower = (words: string) => (words === 'Everything' ? 'everything' : words)
/** 03's reasons for refusing two traits together. */
export const REFUSALS: Record<string, string> = {
  contradictory: 'These two pull different ways, so the later one rests.',
  pushesUnclear: 'It would push and be stopped at once, so the later one rests.',
  viewEdge: 'It cannot go round the edge of a view that follows it, so the later one rests.',
}
